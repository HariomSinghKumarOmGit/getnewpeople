import "server-only";
import crypto from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSqliteDb } from "@/lib/db/sqlite";
import { DEFAULT_ORG_ID, ensureBootstrapData, seedDemoWorkspace } from "@/lib/db/seed";
import { hashPassword, signToken, verifyPassword, verifySignedToken } from "@/lib/auth/crypto";
import type { SessionUser } from "@/types/agencyos";

export const SESSION_COOKIE_NAME = "agencyos_session";

function ensureSeededDb() {
  const db = getSqliteDb();
  ensureBootstrapData(db);
  seedDemoWorkspace(db);
  return db;
}

export async function getCurrentSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  await io();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const payload = verifySignedToken<{
    userId: string;
    organizationId: string;
    email: string;
    role: SessionUser["role"];
    authMode: "local" | "supabase";
  }>(rawToken);

  if (!payload?.userId) return null;

  const db = ensureSeededDb();
  const row = db
    .prepare(
      "SELECT id, organization_id, email, full_name, role, is_active FROM users WHERE id = ?"
    )
    .get(payload.userId) as
    | {
        id: string;
        organization_id: string;
        email: string;
        full_name: string;
        role: SessionUser["role"];
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active) return null;

  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    authMode: payload.authMode || "local",
  };
}

export async function requirePageSession(): Promise<SessionUser> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function requireApiSession(): Promise<SessionUser | null> {
  return getCurrentSession();
}

export async function createSessionCookie(user: SessionUser): Promise<void> {
  const cookieStore = await cookies();
  const token = signToken({
    userId: user.id,
    organizationId: user.organizationId,
    email: user.email,
    role: user.role,
    authMode: user.authMode,
  });

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export function authenticateLocalUser(
  email: string,
  password: string
): SessionUser | null {
  const db = ensureSeededDb();
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare(
      "SELECT id, organization_id, email, full_name, role, password_hash, is_active FROM users WHERE lower(email) = ?"
    )
    .get(normalizedEmail) as
    | {
        id: string;
        organization_id: string;
        email: string;
        full_name: string;
        role: SessionUser["role"];
        password_hash: string | null;
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active || !row.password_hash) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);

  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    authMode: "local",
  };
}

export function authenticateDemoAdmin(): SessionUser {
  const db = ensureSeededDb();
  const row = db
    .prepare(
      "SELECT id, organization_id, email, full_name, role FROM users WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1"
    )
    .get(DEFAULT_ORG_ID) as {
    id: string;
    organization_id: string;
    email: string;
    full_name: string;
    role: SessionUser["role"];
  };

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);

  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    authMode: "local",
  };
}

export function registerLocalUser(input: {
  email: string;
  fullName: string;
  password: string;
}): { ok: true; user: SessionUser } | { ok: false; error: string } {
  const db = ensureSeededDb();
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@") || input.password.length < 8) {
    return {
      ok: false,
      error: "Provide a valid email and a password of at least 8 characters.",
    };
  }

  const existing = db.prepare("SELECT id FROM users WHERE lower(email) = ?").get(email);
  if (existing) {
    return { ok: false, error: "An account with this email already exists." };
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO users (id, organization_id, email, full_name, role, password_hash, last_login_at)
     VALUES (?, ?, ?, ?, 'admin', ?, datetime('now'))`
  ).run(id, DEFAULT_ORG_ID, email, input.fullName.trim() || "Agency Operator", hashPassword(input.password));

  return {
    ok: true,
    user: {
      id,
      organizationId: DEFAULT_ORG_ID,
      email,
      fullName: input.fullName.trim() || "Agency Operator",
      role: "admin",
      authMode: "local",
    },
  };
}
