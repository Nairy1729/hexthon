import { NextResponse, type NextRequest } from "next/server";

const PERSONA_COOKIE = "verdict_persona";

function personaHome(value: string | undefined): string {
  if (value === "candidate") {
    return "/candidate";
  }
  if (value === "evaluator") {
    return "/evaluator";
  }
  if (value === "admin") {
    return "/admin";
  }
  return "/candidate";
}

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // `(marketing)` owns `/`. That page stays reachable and is not redirected.
  if (pathname === "/") {
    return applySecurityHeaders(NextResponse.next());
  }

  if (pathname === "/enter") {
    const destination = personaHome(
      request.cookies.get(PERSONA_COOKIE)?.value,
    );
    return applySecurityHeaders(NextResponse.redirect(new URL(destination, request.url)));
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
