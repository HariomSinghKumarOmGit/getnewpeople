import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { generatePersonalizedOutreach } from "@/lib/ai/provider";
import {
  sendEmailViaConfiguredChannel,
  sendWhatsAppTemplateOrText,
} from "@/lib/services/outreach";
import type { AIProviderType } from "@/types/agencyos";

const OutreachActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_campaign"),
    name: z.string().min(3),
    targetIndustry: z.string().optional(),
    targetMarket: z.string().default("ALL"),
    channel: z.enum(["email", "whatsapp", "phone_callback", "contact_form"]),
    sequenceSteps: z
      .array(
        z.object({
          day: z.number().int().min(1),
          label: z.string(),
          templateHint: z.string(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("approve_campaign"),
    campaignId: z.string(),
  }),
  z.object({
    action: z.literal("draft_message"),
    leadId: z.string(),
    campaignId: z.string().optional().nullable(),
    channel: z.enum(["email", "whatsapp", "phone_callback", "contact_form"]).default("email"),
    stepNumber: z.number().int().min(1).default(1),
    aiProvider: z.enum(["local_heuristic", "ollama", "gemini", "openai"]).optional(),
  }),
  z.object({
    action: z.literal("approve_and_send"),
    messageId: z.string(),
  }),
  z.object({
    action: z.literal("reject_message"),
    messageId: z.string(),
  }),
  z.object({
    action: z.literal("log_reply"),
    messageId: z.string(),
    sentiment: z.enum(["positive", "negative", "opt_out", "callback_requested"]),
    replyText: z.string().min(2),
  }),
]);

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  return NextResponse.json({
    campaigns: repo.listCampaigns(),
    messages: repo.listOutreachMessages(),
    suppressionList: repo.listSuppressionList(),
  });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = OutreachActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid outreach request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const repo = getRepo(user.organizationId);
    const org = repo.getOrganization();
    const data = parsed.data;

    if (data.action === "create_campaign") {
      const campaign = repo.createCampaign({ ...data, actorUserId: user.id });
      return NextResponse.json({ campaign }, { status: 201 });
    }

    if (data.action === "approve_campaign") {
      repo.approveCampaign(data.campaignId, user.id);
      return NextResponse.json({ ok: true });
    }

    if (data.action === "draft_message") {
      const detail = repo.getLeadDetail(data.leadId);
      if (!detail) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

      const findings = detail.lead.latestResearch?.verifiedFindings || [
        `${detail.lead.businessName} operates in ${detail.lead.city}, ${detail.lead.country}`,
      ];
      const opportunities = [
        ...(detail.lead.latestResearch?.marketingOpportunities || []),
        ...(detail.lead.latestResearch?.automationOpportunities || []),
      ];

      const aiRes = await generatePersonalizedOutreach(
        detail.lead,
        data.channel,
        findings,
        opportunities,
        org.name,
        repo.getAIConfig(data.aiProvider as AIProviderType | undefined)
      );

      const created = repo.createOutreachDraft({
        campaignId: data.campaignId ?? null,
        leadId: data.leadId,
        stepNumber: data.stepNumber,
        channel: data.channel,
        subject: aiRes.data.subject,
        body: aiRes.data.body,
        personalizationEvidence: aiRes.data.personalizationEvidence,
        actorUserId: user.id,
      });

      if (!created.ok) {
        return NextResponse.json({ error: created.error }, { status: 400 });
      }
      return NextResponse.json({
        messageId: created.id,
        usedProvider: aiRes.usedProvider,
      });
    }

    if (data.action === "reject_message") {
      repo.markMessageStatus(data.messageId, { approvalStatus: "rejected" });
      return NextResponse.json({ ok: true });
    }

    if (data.action === "approve_and_send") {
      const msg = repo.listOutreachMessages().find((m) => m.id === data.messageId);
      if (!msg) return NextResponse.json({ error: "Message not found" }, { status: 404 });

      const detail = repo.getLeadDetail(msg.leadId);
      if (!detail) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

      // Check campaign manual approval gate if attached to a campaign
      if (msg.campaignId) {
        const camp = repo.listCampaigns().find((c) => c.id === msg.campaignId);
        if (camp && camp.requiresManualApproval && camp.status !== "active") {
          return NextResponse.json(
            { error: "Campaign must be manually approved before sending outreach." },
            { status: 400 }
          );
        }
      }

      if (
        detail.lead.consentStatus === "opted_out" ||
        detail.lead.consentStatus === "dnd_blocked" ||
        repo.isSuppressed(msg.recipientEmail, "email") ||
        repo.isSuppressed(msg.recipientPhone, "whatsapp")
      ) {
        repo.markMessageStatus(msg.id, {
          approvalStatus: "rejected",
          deliveryStatus: "blocked_suppression",
          errorMessage: "Blocked by suppression list / opt-out status.",
        });
        return NextResponse.json(
          { error: "Blocked by suppression list / opt-out status." },
          { status: 400 }
        );
      }

      repo.markMessageStatus(msg.id, { approvalStatus: "approved" });

      if (msg.channel === "email") {
        if (!msg.recipientEmail) {
          repo.markMessageStatus(msg.id, {
            deliveryStatus: "failed",
            errorMessage: "No verified recipient email on lead.",
          });
          return NextResponse.json(
            { error: "No verified recipient email attached to this lead." },
            { status: 400 }
          );
        }
        const smtpCreds = repo.getDecryptedProviderConfig("gmail_smtp");
        const googleCal = repo.getCalendarSettings();
        const delivery = await sendEmailViaConfiguredChannel({
          to: msg.recipientEmail,
          subject: msg.subject || "AgencyOS Growth Note",
          body: msg.body,
          gmailAccessToken: googleCal.accessToken,
          smtpConfig: {
            host: smtpCreds.SMTP_HOST,
            port: smtpCreds.SMTP_PORT ? Number(smtpCreds.SMTP_PORT) : undefined,
            user: smtpCreds.SMTP_USER,
            pass: smtpCreds.SMTP_PASS,
            fromEmail: smtpCreds.SMTP_FROM_EMAIL,
            fromName: smtpCreds.SMTP_FROM_NAME || org.name,
          },
        });

        repo.markMessageStatus(msg.id, {
          deliveryStatus: delivery.delivered ? "sent" : "failed",
          providerMessageId: delivery.providerMessageId,
          errorMessage: delivery.error || null,
        });

        if (delivery.delivered) {
          repo.updateLeadStage(msg.leadId, "Outreach Sent", user.id);
          repo.incrementIntegrationUsage("gmail_smtp", 1);
          repo.addConversationMessage({
            leadId: msg.leadId,
            channel: "email",
            direction: "outbound",
            senderLabel: org.name,
            subject: msg.subject,
            messageText: msg.body,
            sentiment: "neutral",
            actorUserId: user.id,
          });
        }

        return NextResponse.json({ delivery });
      }

      if (msg.channel === "whatsapp") {
        if (!msg.recipientPhone) {
          return NextResponse.json({ error: "No phone number available." }, { status: 400 });
        }
        const waCreds = repo.getDecryptedProviderConfig("whatsapp");
        const delivery = await sendWhatsAppTemplateOrText({
          toPhone: msg.recipientPhone,
          body: msg.body,
          accessToken: waCreds.WHATSAPP_ACCESS_TOKEN,
          phoneNumberId: waCreds.WHATSAPP_PHONE_NUMBER_ID,
        });
        repo.markMessageStatus(msg.id, {
          deliveryStatus: delivery.delivered ? "sent" : "failed",
          providerMessageId: delivery.providerMessageId,
          errorMessage: delivery.error || null,
        });
        if (delivery.delivered) {
          repo.updateLeadStage(msg.leadId, "Outreach Sent", user.id);
          repo.incrementIntegrationUsage("whatsapp", 1);
        }
        return NextResponse.json({ delivery });
      }

      // phone_callback or contact_form marked approved/queued
      repo.markMessageStatus(msg.id, { deliveryStatus: "queued" });
      return NextResponse.json({ ok: true, delivery: { delivered: false, provider: "draft_only" } });
    }

    if (data.action === "log_reply") {
      const msg = repo.listOutreachMessages().find((m) => m.id === data.messageId);
      if (!msg) return NextResponse.json({ error: "Message not found" }, { status: 404 });

      const statusMap = {
        positive: "positive_reply",
        negative: "negative_reply",
        opt_out: "opted_out",
        callback_requested: "positive_reply",
      } as const;

      repo.markMessageStatus(msg.id, { deliveryStatus: statusMap[data.sentiment] });
      repo.addConversationMessage({
        leadId: msg.leadId,
        channel: msg.channel === "whatsapp" ? "whatsapp" : "email",
        direction: "inbound",
        senderLabel: msg.businessName || "Prospect",
        subject: msg.subject ? `Re: ${msg.subject}` : null,
        messageText: data.replyText,
        sentiment: data.sentiment,
        actorUserId: user.id,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unhandled action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Outreach operation failed" },
      { status: 500 }
    );
  }
}
