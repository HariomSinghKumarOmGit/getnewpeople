import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { checkOllamaHealth } from "@/lib/ai/provider";
import { verifySupabaseConnection } from "@/lib/db/supabase";

const SaveIntegrationSchema = z.object({
  provider: z.string().min(2),
  secrets: z.record(z.string(), z.string()),
});

export async function GET() {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const repo = getRepo(user.organizationId);
  const ollama = await checkOllamaHealth(
    repo.getDecryptedProviderConfig("ollama").OLLAMA_BASE_URL
  );
  return NextResponse.json({
    integrations: repo.listIntegrations(),
    ollamaHealth: ollama,
  });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();

  if (body?.action === "test_supabase") {
    const result = await verifySupabaseConnection();
    return NextResponse.json(result);
  }

  if (body?.action === "test_ollama") {
    const result = await checkOllamaHealth(body.baseUrl);
    return NextResponse.json(result);
  }

  const parsed = SaveIntegrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credentials payload" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  repo.saveIntegrationSecret(parsed.data.provider, parsed.data.secrets, user.id);
  return NextResponse.json({ integrations: repo.listIntegrations() });
}

export async function DELETE(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider");
  if (!provider) {
    return NextResponse.json({ error: "provider query parameter required" }, { status: 400 });
  }
  const repo = getRepo(user.organizationId);
  repo.disconnectIntegration(provider, user.id);
  return NextResponse.json({ integrations: repo.listIntegrations() });
}
