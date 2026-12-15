import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AREAS, areaFromPath, areaFromSubdomain } from "@/lib/areas";
import { isOldBrowser, oldBrowserPage } from "@/lib/old-browser";

/**
 * Proxy (Next.js 16 name for middleware) — Spec 1a.
 * - app.sunnyfoods.com.ph   -> /staff/...   (internal app)
 * - order.sunnyfoods.com.ph -> /portal/...  (customer portal)
 * - agent.sunnyfoods.com.ph -> /agent/...   (agent portal)
 * A subdomain can never open another area's pages.
 * Also keeps the Supabase login session fresh.
 */
export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const url = request.nextUrl.clone();
  const path = url.pathname;
  const hostArea = areaFromSubdomain(host);
  const pathArea = areaFromPath(path);

  let response: NextResponse;

  // Which app is this request for? Told to the server as "x-sf-area" (always overwritten here, so a
  // browser cannot send its own). Pages and Server Actions carry the app in the address; an /api call on
  // an address without a subdomain (test address) carries it in the page it was sent from.
  const reqHeaders = new Headers(request.headers);
  reqHeaders.set("x-sf-area", hostArea ?? pathArea ?? areaFromReferer(request) ?? "");

  // Internet Explorer cannot run this app: show a plain "use Chrome or Edge" page instead of a broken one.
  if (isOldBrowser(request.headers.get("user-agent") ?? "") && !path.startsWith("/api/")) {
    return new NextResponse(oldBrowserPage(request.nextUrl.href), { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }

  // Just logged in on the server (passwordLogin adds ?li=1): did the phone keep the login cookie?
  // If not, say so on the login page instead of silently showing the login again.
  if (url.searchParams.get("li") === "1") {
    const kept = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
    const area = hostArea ?? pathArea ?? "internal";
    if (kept) url.searchParams.delete("li");
    else { url.pathname = `${AREAS[area].prefix}/login`; url.search = "?error=cookies_blocked"; }
    return NextResponse.redirect(url);
  }

  if (hostArea) {
    const prefix = AREAS[hostArea].prefix;
    // Owner's read-only "View as…" preview (Master Control): on the staff subdomain only,
    // the portal/agent screens may open while the preview cookie is set. The server still
    // checks the owner's permission before showing anything (getSession).
    const viewAsPreview = hostArea === "internal" && Boolean(request.cookies.get("sf_view_as")?.value)
      && (pathArea === "portal" || pathArea === "agent");
    if (pathArea && pathArea !== hostArea && !viewAsPreview) {
      // e.g. order.sunnyfoods.com.ph/staff/... -> blocked
      url.pathname = "/not-found";
      return NextResponse.rewrite(url, { status: 404 });
    }
    if (path === "/manifest.webmanifest") {
      url.pathname = `/api/manifest/${hostArea}`;
      response = NextResponse.rewrite(url, { request: { headers: reqHeaders } });
    } else if (!pathArea && !path.startsWith("/api/")) {
      url.pathname = path === "/" ? prefix : prefix + path;
      response = NextResponse.rewrite(url, { request: { headers: reqHeaders } });
    } else {
      response = NextResponse.next({ request: { headers: reqHeaders } });
    }
  } else {
    response = NextResponse.next({ request: { headers: reqHeaders } });
  }

  // Keep the Supabase session cookie fresh (login stays valid).
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (supabaseUrl && key) {
    const supabase = createServerClient(supabaseUrl, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    await supabase.auth.getClaims();
  }

  response.headers.set("x-area", hostArea ?? pathArea ?? "");
  return response;
}

/** The app of the page a request was sent from (same site only). */
function areaFromReferer(request: NextRequest) {
  const ref = request.headers.get("referer");
  if (!ref) return null;
  try {
    const u = new URL(ref);
    return u.host === request.nextUrl.host ? areaFromPath(u.pathname) : null;
  } catch {
    return null;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|icons/|logo|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
