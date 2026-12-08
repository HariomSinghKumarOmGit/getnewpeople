import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionCookie, registerLocalUser } from "@/lib/auth/session";

const RegisterSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  password: z.string().min(8),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide valid name, email, and 8+ char password." },
        { status: 400 }
      );
    }
    const res = registerLocalUser(parsed.data);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 409 });
    }
    await createSessionCookie(res.user);
    return NextResponse.json({ user: res.user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}
