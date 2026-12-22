// Keep the shared project's publishable key out of static assets.
const routes = new Set([
  "/functions/v1/kupa-login",
  "/auth/v1/token",
  "/auth/v1/logout",
  "/auth/v1/user",

  "/rest/v1/rpc/kupa_access",
  "/rest/v1/rpc/kupa_users_admin",
  "/rest/v1/rpc/foodSupport_api",
  "/rest/v1/rpc/bartler_month",
]);
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const path = url.pathname.slice(4);
    const file =
      /^\/storage\/v1\/object\/(authenticated\/)?bartler-receipts\/\d{4}-\d{2}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.xlsx$/.test(
        path,
      );
    if (
      !(routes.has(path) || file) ||
      !["POST", "GET"].includes(req.method) ||
      req.headers.get("Sec-Fetch-Site") === "cross-site"
    )
      return new Response(null, { status: 403 });
    const key = env.SUPABASE_PUBLISHABLE_KEY;
    if (!key) return new Response("Configuration required", { status: 503 });
    const headers = new Headers({ apikey: key });
    for (const h of [
      "Content-Type",
      "Authorization",
      "X-Supabase-Api-Version",
      "X-Upsert",
      "Cache-Control",
    ]) {
      const v = req.headers.get(h);
      if (v && v !== "Bearer local-proxy") headers.set(h, v);
    }
    const res = await fetch(
      "https://vwoyntyqjrlwkrwvmgxx.supabase.co" + path + url.search,
      { method: req.method, headers, body: req.body, redirect: "manual" },
    );
    return new Response(res.body, {
      status: res.status,
      headers: {
        "Content-Type":
          res.headers.get("Content-Type") || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  },
};
