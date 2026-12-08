import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { clearDemoWorkspace, seedDemoWorkspace } from "@/lib/db/seed";
import { getSqliteDb } from "@/lib/db/sqlite";

const UpdateSettingsSchema = z.object({
  action: z
    .enum(["update_org", "rescore_all", "add_suppression", "clear_demo", "reseed_demo"])
    .default("update_org"),
  name: z.string().min(2).optional(),
  primaryMarket: z.string().optional(),
  defaultCurrency: z.string().optional(),
  defaultTimezone: z.string().optional(),
  servicesOffered: z.array(z.string()).optional(),
  dailyTargets: z
    .object({
      qualified_prospects: z.number().int().min(1),
      confirmed_consultations: z.number().int().min(1),
      completed_meetings: z.number().int().min(1),
    })
    .optional(),
  scoringRules: z
    .object({
      industry_relevance: z.number().int().min(0).max(50),
      service_compatibility: z.number().int().min(0).max(50),
      website_opportunity: z.number().int().min(0).max(50),
      marketing_opportunity: z.number().int().min(0).max(50),
      automation_opportunity: z.number().int().min(0).max(50),
      business_activity: z.number().int().min(0).max(50),
      verified_contact: z.number().int().min(0).max(50),
      engagement: z.number().int().min(0).max(50),
      buying_intent: z.number().int().min(0).max(50),
    })
    .optional(),
  suppression: z
    .object({
      channel: z.enum(["all", "email", "whatsapp", "phone"]),
      identifier: z.string().min(3),
      reason: z.string().min(2),
    })
    .optional(),
});

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  return NextResponse.json({
    organization: repo.getOrganization(),
    suppressionList: repo.listSuppressionList(),
    auditLogs: repo.listAuditLogs(50),
  });
}

export async function PATCH(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings payload" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  const d = parsed.data;

  if (d.action === "clear_demo") {
    const res = clearDemoWorkspace(getSqliteDb());
    return NextResponse.json({ ok: true, ...res });
  }
  if (d.action === "reseed_demo") {
    const res = seedDemoWorkspace(getSqliteDb());
    return NextResponse.json({ ok: true, ...res });
  }
  if (d.action === "rescore_all") {
    const count = repo.rescoreAllLeads(user.id);
    return NextResponse.json({ ok: true, rescored: count });
  }
  if (d.action === "add_suppression" && d.suppression) {
    repo.addSuppression(
      d.suppression.channel,
      d.suppression.identifier,
      d.suppression.reason,
      undefined,
      user.id
    );
    return NextResponse.json({ suppressionList: repo.listSuppressionList() });
  }

  const updated = repo.updateOrganization(
    {
      name: d.name,
      primaryMarket: d.primaryMarket,
      defaultCurrency: d.defaultCurrency,
      defaultTimezone: d.defaultTimezone,
      servicesOffered: d.servicesOffered,
      dailyTargets: d.dailyTargets,
      scoringRules: d.scoringRules,
    },
    user.id
  );
  return NextResponse.json({ organization: updated });
}
