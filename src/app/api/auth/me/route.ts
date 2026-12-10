import { NextResponse } from "next/server";
import { getVerifiedJwtFromCookies } from "@/lib/auth/session";

export async function GET() {
  const payload = await getVerifiedJwtFromCookies();

  if (!payload) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json(
    {
      user: {
        id: payload.sub,
        email: payload.email,
        full_name: payload.full_name,
        roles: payload.roles,
      },
    },
    { status: 200 }
  );
}
