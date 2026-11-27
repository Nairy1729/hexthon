import { NextResponse, type NextRequest } from "next/server";

const PERSONA_COOKIE = "verdict_persona";

function personaHome(value: string | undefined): string {
  if (value === "candidate") {
    return "/candidate";
  }
  if (value === "evaluator") {
    return "/evaluator";
  }
  return "/admin";
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // `(marketing)` owns `/`. That page stays reachable and is not redirected.
  if (pathname === "/") {
    return NextResponse.next();
  }

  if (pathname === "/enter") {
    const destination = personaHome(
      request.cookies.get(PERSONA_COOKIE)?.value,
    );
    return NextResponse.redirect(new URL(destination, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
