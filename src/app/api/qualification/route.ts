import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { extractQualificationFromTranscript } from "@/lib/ai/provider";
import { dispatchConsentCall } from "@/lib/services/telephony";
import type { AIProviderType } from "@/types/agencyos";

const QualificationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("initiate_call_and_extract"),
    leadId: z.string(),
    provider: z.enum(["exotel", "twilio", "human_sdr", "ai_simulator"]).default("ai_simulator"),
    consentToRecord: z.boolean().default(true),
    retentionDays: z.number().int().min(1).max(365).default(90),
    transcriptText: z.string().min(10),
    aiProvider: z.enum(["local_heuristic", "ollama", "gemini", "openai"]).optional(),
  }),
  z.object({
    action: z.literal("delete_transcript"),
    callSessionId: z.string(),
  }),
]);

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId") || undefined;
  const repo = getRepo(user.organizationId);
  return NextResponse.json({ qualifications: repo.listQualifications({ leadId }) });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = QualificationActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid qualification payload" }, { status: 400 });
    }

    const repo = getRepo(user.organizationId);
    const data = parsed.data;

    if (data.action === "delete_transcript") {
      repo.deleteCallTranscript(data.callSessionId, user.id);
      return NextResponse.json({ ok: true });
    }

    const detail = repo.getLeadDetail(data.leadId);
    if (!detail) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

    const org = repo.getOrganization();
    const primaryPhone = detail.contacts.find((c) => c.phone)?.phone || "";
    const dndStatus = detail.contacts.find((c) => c.phone)?.dndStatus || "unchecked";

    const credentials =
      data.provider === "exotel"
        ? repo.getDecryptedProviderConfig("exotel")
        : data.provider === "twilio"
          ? repo.getDecryptedProviderConfig("twilio")
          : {};

    const callDispatch = await dispatchConsentCall({
      provider: data.provider,
      toPhone: primaryPhone || "+0000000000",
      consentStatus: detail.lead.consentStatus,
      dndStatus,
      agencyName: org.name,
      credentials,
    });

    if (!callDispatch.initiated) {
      return NextResponse.json(
        {
          error: callDispatch.blockedReason || "Call blocked by consent gate.",
          status: callDispatch.status,
        },
        { status: 400 }
      );
    }

    const extracted = await extractQualificationFromTranscript(
      detail.lead,
      data.transcriptText,
      repo.getAIConfig(data.aiProvider as AIProviderType | undefined)
    );

    const turns = data.transcriptText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const isProspect = /^(prospect|client|user|caller):/i.test(line);
        const text = line.replace(/^(assistant|ai|agent|prospect|client|user|caller):\s*/i, "");
        return {
          role: (isProspect ? "prospect" : "assistant") as "assistant" | "prospect",
          text,
          timestamp: `00:${String(i * 15).padStart(2, "0")}`,
        };
      });

    const saved = repo.saveQualificationResult({
      leadId: data.leadId,
      provider: data.provider,
      consentVerified:
        detail.lead.consentStatus === "opted_in" ||
        detail.lead.consentStatus === "callback_requested",
      externalCallSid: callDispatch.externalCallSid,
      callStatus: extracted.data.interestLevel === "declined" ? "declined" : "completed",
      transcriptTurns: turns,
      rawText: data.consentToRecord ? data.transcriptText : "[Recording/transcript disabled by user]",
      retentionDays: data.retentionDays,
      extracted: extracted.data,
      aiProvider: extracted.usedProvider,
      actorUserId: user.id,
    });

    return NextResponse.json({
      ...saved,
      extracted: extracted.data,
      usedProvider: extracted.usedProvider,
      disclosureScript: callDispatch.disclosureScript,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Qualification failed" },
      { status: 500 }
    );
  }
}
