import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clearAuthJwtCookie } from "@/lib/auth/jwt";

export async function POST() {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore upstream signOut errors and ensure local JWT cookie is cleared
  }

  const response = NextResponse.json({ success: true }, { status: 200 });
  clearAuthJwtCookie(response);
  return response;
}
