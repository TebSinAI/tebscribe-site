// HTTP routing on standard Request/Response objects (Workers, Node 20+, Deno, Bun).
// handle(request, { service, config, adminToken, waitUntil, clientIp }) -> Response
import { HttpError } from "./service.js";
import { safeEqual, randomToken } from "./util.js";
import { adminPage } from "./admin-page.js";

const MAX_BODY = 16_384;
const SEC_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SEC_HEADERS, ...headers } });
}
const errorBody = (code, message, extra) => ({ error: code, message, ...(extra || {}) });

function corsHeaders(origin, config) {
  if (!origin || !config.allowedOrigins.includes(origin)) return { vary: "Origin" };
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

async function readJson(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) throw new HttpError(413, "bad-request", "The request body is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, "bad-request", "The request body is too large.");
  try { return JSON.parse(text); } catch { throw new HttpError(400, "bad-request", "The request body is not valid JSON."); }
}

export async function handle(request, { service, config, adminToken, waitUntil = () => {}, clientIp = null }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  const origin = request.headers.get("origin");
  const isPublic = path === "/v1/reports" || path === "/v1/reports/status" || path === "/v1/pool";
  const cors = isPublic ? corsHeaders(origin, config) : {};

  try {
    if (method === "OPTIONS") {
      if (isPublic && cors["access-control-allow-origin"]) return new Response(null, { status: 204, headers: cors });
      return new Response(null, { status: 403, headers: { vary: "Origin" } });
    }
    // A browser on another site may not use the public endpoints (non-browser clients send no Origin).
    if (isPublic && origin && !config.allowedOrigins.includes(origin) && method !== "GET") {
      return json(403, errorBody("unauthorized", "This origin is not allowed."), cors);
    }

    if (path === "/v1/reports" && method === "POST") {
      const body = await readJson(request);
      const res = await service.acceptReport(body, { ip: clientIp });
      waitUntil(service.processPending({ only: res.id }).catch(() => {}));
      return json(202, res, cors);
    }
    if (path === "/v1/reports/status" && method === "POST") {
      const body = await readJson(request);
      return json(200, await service.statusLookup(body), cors);
    }
    if (path === "/v1/pool" && method === "GET") {
      return json(200, await service.getPool(), { ...cors, "cache-control": "public, max-age=60" });
    }
    if (path === "/admin" && method === "GET") {
      const nonce = randomToken(16);
      return new Response(adminPage(nonce), {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
          "x-frame-options": "DENY",
          "x-robots-tag": "noindex, nofollow",
          ...SEC_HEADERS,
        },
      });
    }
    if (path === "/" && method === "GET") {
      return new Response("USMLE practice question review service. Owner page: /admin\n", { headers: { "content-type": "text/plain; charset=utf-8", ...SEC_HEADERS } });
    }

    if (path.startsWith("/v1/admin/")) {
      const auth = request.headers.get("authorization") || "";
      const given = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      const ok = typeof adminToken === "string" && adminToken.length >= 16 && given.length > 0 && (await safeEqual(given, adminToken));
      if (!ok) return json(401, errorBody("unauthorized", "Admin token missing or wrong."), { "www-authenticate": "Bearer" });

      let m;
      if (path === "/v1/admin/reports" && method === "GET") {
        return json(200, await service.listReports({ status: url.searchParams.get("status") || "open", limit: url.searchParams.get("limit") || 25, cursor: url.searchParams.get("cursor") || undefined }));
      }
      if ((m = path.match(/^\/v1\/admin\/reports\/([^/]+)$/)) && method === "GET") {
        return json(200, await service.getReport(m[1]));
      }
      if ((m = path.match(/^\/v1\/admin\/reports\/([^/]+)\/action$/)) && method === "POST") {
        const body = await readJson(request);
        const { processNow, ...res } = await service.adminAction(m[1], body);
        if (processNow) waitUntil(service.processPending({ only: m[1] }).catch(() => {}));
        return json(200, res);
      }
      if (path === "/v1/admin/overrides" && method === "GET") {
        return json(200, await service.listOverrides(), { "content-disposition": 'inline; filename="qbank-overrides.json"' });
      }
      if ((m = path.match(/^\/v1\/admin\/overrides\/([^/]+)\/folded$/)) && method === "POST") {
        const text = await request.text();
        let body = {};
        if (text.trim()) { try { body = JSON.parse(text); } catch { throw new HttpError(400, "bad-request", "The request body is not valid JSON."); } }
        return json(200, await service.markFolded(m[1], body));
      }
      return json(404, errorBody("not-found", "No such admin endpoint."));
    }
    return json(404, errorBody("not-found", "No such endpoint."), cors);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, errorBody(e.code, e.message, e.extra), cors);
    console.error("internal error", e && e.stack ? e.stack : e);
    return json(500, errorBody("internal", "Something went wrong on the review service."), cors);
  }
}
