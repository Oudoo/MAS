import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/server/db";
import { AccessDeniedError } from "@/server/domain/errors";
import { newSessionToken, sessionIdFromToken, verifyPasscode } from "./passcode";

export const SESSION_COOKIE = "mas_session";
import { OWNER_USER_ID_CONST } from "@/server/demo/constants";

export const OWNER_USER_ID = OWNER_USER_ID_CONST;
const SESSION_DAYS = 7;

export interface SessionUser {
  userId: string;
  name: string;
  role: "OWNER";
}

export const getSession = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: sessionIdFromToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  if (session.user.role !== "OWNER") return null;
  return { userId: session.user.id, name: session.user.name, role: "OWNER" };
});

/** For pages: unauthenticated visitors are sent to the demo sign-in. */
export async function requireOwnerPage(nextPath = "/app/today"): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return session;
}

/** For server actions and route handlers: throws instead of redirecting. */
export async function requireOwner(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new AccessDeniedError();
  return session;
}

export async function signInWithPasscode(passcode: string): Promise<boolean> {
  const owner = await db.user.findUnique({ where: { id: OWNER_USER_ID } });
  if (!owner || !(await verifyPasscode(passcode, owner.passcodeHash))) return false;
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({ data: { id: sessionIdFromToken(token), userId: owner.id, expiresAt } });
  const proto = (await headers()).get("x-forwarded-proto");
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: proto === "https" || process.env.COOKIE_SECURE === "true",
    expires: expiresAt,
  });
  return true;
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { id: sessionIdFromToken(token) } });
  }
  jar.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
}
