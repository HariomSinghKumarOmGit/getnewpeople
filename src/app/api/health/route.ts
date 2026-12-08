import { NextResponse } from "next/server";
import { checkOllamaHealth } from "@/lib/ai/provider";
import { getSqliteDb } from "@/lib/db/sqlite";
import { isSupabaseConfigured } from "@/lib/db/supabase";

export async function GET() {
  let dbReady = false;
  try {
    const db = getSqliteDb();
    db.prepare("SELECT 1").get();
    dbReady = true;
  } catch {
    dbReady = false;
  }
  const ollama = await checkOllamaHealth();

  return NextResponse.json({
    ok: dbReady,
    service: "AgencyOS",
    sqliteReady: dbReady,
    supabaseConfigured: isSupabaseConfigured(),
    ollama,
  });
}
