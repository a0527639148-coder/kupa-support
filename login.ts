import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const url = Deno.env.get("SUPABASE_URL")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(
  url,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  options,
);
const deny = () => Response.json({ error: "denied" }, { status: 401 });
Deno.serve(async (req) => {
  if (req.method !== "POST") return deny();
  try {
    const { username, password, code } = await req.json();
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    )
      return deny();
    const { data: r } = await admin
      .from("kupa_activation")
      .select("login_id,activation_code")
      .eq("username", username.trim() === "אסתי" ? "אסתר" : username.trim())
      .single();
    if (!r) return deny();
    const email = r.login_id + "@kupa.invalid";
    if (r.activation_code) {
      if (typeof code !== "string" || code.trim() !== r.activation_code)
        return deny();
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: username.trim() },
      });
    }
    const auth = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
    const {
      data: { session },
    } = await auth.auth.signInWithPassword({ email, password });
    if (!session) return deny();
    const { error } = await auth.rpc("kupa_access");
    if (error) return deny();
    return Response.json(
      {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return deny();
  }
});
