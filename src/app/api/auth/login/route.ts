import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateDemoAdmin,
  authenticateLocalUser,
  createSessionCookie,
} from "@/lib/auth/session";

const LoginSchema = z.object({
  mode: z.enum(["credentials", "demo"]).default("credentials"),
  email: z.string().email().optional(),
  password: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid login payload." }, { status: 400 });
    }

    if (parsed.data.mode === "demo") {
      const user = authenticateDemoAdmin();
      await createSessionCookie(user);
      return NextResponse.json({ user });
    }

    if (!parsed.data.email || !parsed.data.password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const user = authenticateLocalUser(parsed.data.email, parsed.data.password);
    if (!user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await createSessionCookie(user);
    return NextResponse.json({ user });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Authentication failed" },
      { status: 500 }
    );
  }
}
