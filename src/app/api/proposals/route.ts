import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";

const CreateProposalSchema = z.object({
  leadId: z.string(),
  title: z.string().min(3),
  services: z.array(z.string()).min(1),
  amount: z.number().positive(),
  currency: z.string().default("INR"),
  validUntil: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const PatchProposalSchema = z.object({
  proposalId: z.string(),
  status: z.enum(["draft", "sent", "negotiating", "accepted", "declined"]),
});

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  return NextResponse.json({ proposals: repo.listProposals() });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const parsed = CreateProposalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid proposal payload" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  const proposal = repo.createProposal({ ...parsed.data, actorUserId: user.id });
  return NextResponse.json({ proposal }, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const parsed = PatchProposalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid proposal update" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  repo.updateProposalStatus(parsed.data.proposalId, parsed.data.status, user.id);
  return NextResponse.json({ ok: true });
}
