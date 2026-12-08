import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";

const ResearchReqSchema = z.object({
  leadIds: z.array(z.string()).min(1).max(10),
  provider: z.enum(["local_heuristic", "ollama", "gemini", "openai"]).optional(),
});

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = ResearchReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Provide 1-10 leadIds." }, { status: 400 });
    }

    const repo = getRepo(user.organizationId);
    const results = [];
    for (const leadId of parsed.data.leadIds) {
      const res = await repo.runBusinessResearch(leadId, {
        provider: parsed.data.provider,
        actorUserId: user.id,
      });
      results.push({ leadId, ...res });
    }

    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Research run failed" },
      { status: 500 }
    );
  }
}
