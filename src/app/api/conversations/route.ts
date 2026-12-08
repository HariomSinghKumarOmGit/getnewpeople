import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";

const ConversationPostSchema = z.object({
  leadId: z.string(),
  channel: z.enum(["email", "whatsapp", "phone", "web_form"]).default("email"),
  direction: z.enum(["outbound", "inbound"]).default("inbound"),
  senderLabel: z.string().min(1),
  subject: z.string().optional().nullable(),
  messageText: z.string().min(1),
  sentiment: z
    .enum(["positive", "neutral", "negative", "opt_out", "callback_requested"])
    .default("neutral"),
});

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId") || undefined;
  const repo = getRepo(user.organizationId);
  return NextResponse.json({ conversations: repo.listConversations({ leadId }) });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const parsed = ConversationPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid conversation payload" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  const id = repo.addConversationMessage({ ...parsed.data, actorUserId: user.id });
  return NextResponse.json({ id }, { status: 201 });
}
