import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clearAuthJwtCookie } from "@/lib/auth/jwt";

async function handleSignOut(request: NextRequest) {
  const { origin } = new URL(request.url);
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore signout errors and redirect anyway
  }
  const response = NextResponse.redirect(`${origin}/login`, { status: 302 });
  clearAuthJwtCookie(response);
  return response;
}

export async function POST(request: NextRequest) {
  return handleSignOut(request);
}

export async function GET(request: NextRequest) {
  return handleSignOut(request);
}
