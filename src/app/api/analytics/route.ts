import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const range = searchParams.get("range") || "30";
  const repo = getRepo(user.organizationId);
  const parsedRange =
    range === "today" ? "today" : range === "all" ? "all" : Number(range || 30);
  return NextResponse.json(repo.getAnalyticsSummary(parsedRange));
}
