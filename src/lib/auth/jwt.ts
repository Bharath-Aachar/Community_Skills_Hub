import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";

export const AUTH_COOKIE_NAME = "csh_auth_token";

const JWT_ISSUER = "community-skills-hub";
const JWT_AUDIENCE = "community-skills-hub-users";

export const REMEMBER_ME_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 1 day

export interface AppJwtPayload {
  sub: string;
  email: string;
  full_name: string;
  roles: string[];
  iat?: number;
  exp?: number;
}

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error(
      "JWT_SECRET environment variable must be configured with at least 32 characters."
    );
  }
  return new TextEncoder().encode(secret.trim());
}

/**
 * Signs an HS256 application JWT containing the authenticated user's
 * verified identity and authoritative roles.
 */
export async function signAppJwt(
  payload: Omit<AppJwtPayload, "iat" | "exp">,
  expiresIn: string = "7d"
): Promise<string> {
  return new SignJWT({
    email: payload.email,
    full_name: payload.full_name,
    roles: payload.roles,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecretKey());
}

/**
 * Verifies an HS256 application JWT signature, issuer, audience, and expiry.
 * Returns null if the token is missing, malformed, expired, or invalid.
 */
export async function verifyAppJwt(
  token: string | undefined | null
): Promise<AppJwtPayload | null> {
  if (!token || typeof token !== "string" || !token.trim()) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token.trim(), getJwtSecretKey(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      return null;
    }

    const email = typeof payload.email === "string" ? payload.email : "";
    const full_name =
      typeof payload.full_name === "string" ? payload.full_name : "";
    const roles = Array.isArray(payload.roles)
      ? payload.roles.filter((r): r is string => typeof r === "string")
      : ["participant"];

    return {
      sub: payload.sub,
      email,
      full_name,
      roles: roles.length > 0 ? roles : ["participant"],
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Attaches the signed application JWT to an httpOnly cookie on the response.
 */
export function setAuthJwtCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number = REMEMBER_ME_MAX_AGE_SECONDS
): void {
  response.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  });
}

/**
 * Clears the application JWT cookie from the response.
 */
export function clearAuthJwtCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
