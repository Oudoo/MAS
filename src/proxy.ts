import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic gate only: visitors without a session cookie are sent to the
 * demo sign-in. Every workspace page and server action still validates the
 * session against the database (see src/server/auth/session.ts).
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("mas_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*"],
};
