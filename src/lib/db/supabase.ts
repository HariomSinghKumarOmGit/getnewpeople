import { createClient } from "@supabase/supabase-js";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function verifySupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      ok: false,
      message: "NEXT_PUBLIC_SUPABASE_URL or Supabase key not configured.",
    };
  }
  try {
    const { error } = await client.from("organizations").select("id").limit(1);
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, message: "Connected to Supabase PostgreSQL." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Failed to reach Supabase",
    };
  }
}
