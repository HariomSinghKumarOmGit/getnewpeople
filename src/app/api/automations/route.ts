import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle_workflow"),
    workflowId: z.string(),
    isEnabled: z.boolean(),
  }),
  z.object({
    action: z.literal("enqueue_job"),
    jobType: z.enum(["research_lead", "rescore_all"]),
    leadId: z.string().optional(),
  }),
  z.object({
    action: z.literal("run_worker"),
    limit: z.number().int().min(1).max(15).default(5),
  }),
]);

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  return NextResponse.json({
    workflows: repo.listWorkflows(),
    jobs: repo.listJobs(),
  });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid automation action" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);

  if (parsed.data.action === "toggle_workflow") {
    repo.toggleWorkflow(parsed.data.workflowId, parsed.data.isEnabled, user.id);
    return NextResponse.json({ ok: true });
  }
  if (parsed.data.action === "enqueue_job") {
    const id = repo.enqueueJob(parsed.data.jobType, {
      leadId: parsed.data.leadId || "",
    });
    return NextResponse.json({ jobId: id }, { status: 201 });
  }
  const summary = await repo.processQueuedJobs(parsed.data.limit, user.id);
  return NextResponse.json(summary);
}
