import { NextResponse, type NextRequest } from "next/server";

// Pages anyone can open. Everything else needs a session cookie (checked properly in getCurrentUser).
const PUBLIC = [/^\/sign-in(\/|$)/, /^\/api\/health$/, /^\/dev\/mail$/];
// The partner API: requests carry an access key instead of a session cookie (checked in each route),
// so cookie-based request forgery doesn't apply.
const PARTNER_API = /^\/api\/v1\//;

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PARTNER_API.test(pathname)) return NextResponse.next();

  // Writes must come from our own pages. Form actions get this from Next.js too; this also covers /api.
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: "Please refresh the page and try again." }, { status: 403 });
    }
  }

  if (PUBLIC.some((p) => p.test(pathname))) return NextResponse.next();

  // Cheap presence check only; signature, expiry and account state are checked on the server.
  if (!req.cookies.get("mb_session")) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    return NextResponse.redirect(new URL("/sign-in", req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
