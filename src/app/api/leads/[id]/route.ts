import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { PIPELINE_STAGES, type PipelineStage } from "@/types/agencyos";

const PatchLeadSchema = z.object({
  pipelineStage: z.enum(PIPELINE_STAGES).optional(),
  consentStatus: z
    .enum(["unknown", "permitted_b2b", "opted_in", "callback_requested", "opted_out", "dnd_blocked"])
    .optional(),
  estimatedDealValue: z.number().nonnegative().optional(),
  collectedRevenue: z.number().nonnegative().optional(),
  lossReason: z.string().optional(),
  note: z.string().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const repo = getRepo(user.organizationId);
  const detail = repo.getLeadDetail(id);
  if (!detail) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  return NextResponse.json(detail);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const parsed = PatchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const repo = getRepo(user.organizationId);
  const existing = repo.getLeadDetail(id);
  if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  if (parsed.data.consentStatus) {
    repo.updateLeadConsent(id, parsed.data.consentStatus, user.id);
  }
  if (
    parsed.data.pipelineStage ||
    parsed.data.estimatedDealValue !== undefined ||
    parsed.data.collectedRevenue !== undefined
  ) {
    repo.updateLeadStage(
      id,
      (parsed.data.pipelineStage || existing.lead.pipelineStage) as PipelineStage,
      user.id,
      {
        estimatedValue: parsed.data.estimatedDealValue,
        collectedRevenue: parsed.data.collectedRevenue,
        lossReason: parsed.data.lossReason,
      }
    );
  }
  if (parsed.data.note?.trim()) {
    repo.addActivity(id, "sales_note", "Sales note added", parsed.data.note.trim(), {}, user.id);
  }

  return NextResponse.json(repo.getLeadDetail(id));
}
