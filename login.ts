import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const url = Deno.env.get("SUPABASE_URL")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(
  url,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  options,
);
const deny = () =>
  Response.json(
    { error: "denied" },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
const encoder = new TextEncoder();
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
function sameProof(left: string, right: string) {
  if (!right || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++)
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}
Deno.serve(async (req) => {
  const garmentOrigin="https://clothing-inventory-f56.pages.dev";
  const guestCors=req.headers.get("origin")===garmentOrigin?{"Access-Control-Allow-Origin":garmentOrigin,"Vary":"Origin"}:{};
  if(req.method==="OPTIONS"&&req.headers.get("origin")===garmentOrigin)return new Response(null,{status:204,headers:{...guestCors,"Access-Control-Allow-Methods":"POST","Access-Control-Allow-Headers":"content-type"}});
  if (req.method !== "POST") return deny();
  try {
    const { username, password, code, linkKey } = await req.json();
    if (
      typeof username !== "string" ||
      username.length > 80 ||
      typeof password !== "string" ||
      password.length > 128
    )
      return deny();
    const name = username.trim() === "אסתי" ? "אסתר" : username.trim();
    const requestedApp = new URL(req.url).searchParams.get("app") || "office";
    const { data: central, error: centralError } = await admin.rpc("kupa_check_central_login", {p_username:name,p_password:password,p_app:requestedApp});
    if (centralError) return deny();
    if (central?.managed) {
      if (!central.ok) return deny();
      if (central.role === "guest") return Response.json({guest:true},{headers:{"Cache-Control":"no-store",...guestCors}});
      const email = central.login_id + "@kupa.invalid";
      const secret = "Aa1!" + await digest("kupa-central-v1:" + central.login_id + ":" + central.auth_seed);
      const auth = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
      let {data:{session}} = await auth.auth.signInWithPassword({email,password:secret});
      if (!session) {
        await admin.auth.admin.createUser({email,password:secret,email_confirm:true,user_metadata:{full_name:central.username}});
        ({data:{session}} = await auth.auth.signInWithPassword({email,password:secret}));
      }
      if (!session) return deny();
      if (central.office) {
        const result = await auth.rpc("kupa_access");
        if(result.error) return deny();
      } else {
        const result=await admin.from("kupa_activation").update({activation_code:null,activated_at:new Date().toISOString()}).eq("username",central.username);
        if(result.error) return deny();
      }
      return Response.json({access_token:session.access_token,refresh_token:session.refresh_token,role:central.role},{headers:{"Cache-Control":"no-store"}});
    }
    // Guest mode is a public demonstration only. Never issue a session or user token.
    if (name === "אורח" || name === "הרשקו") {
      const app = new URL(req.url).searchParams.get("app") || "office";
      const { data: guest } = await admin.from("kupa_activation")
        .select("default_access,clothing_role,user_code")
        .eq("username",name).single();
      if (guest?.default_access === "guest" && !(app === "clothing" && guest.clothing_role)) {
        if (password !== guest.user_code) return deny();
        return Response.json({guest:true}, {headers:{"Cache-Control":"no-store",...guestCors}});
      }
    }
    const { data: r } = await admin
      .from("kupa_activation")
      .select("login_id,activation_code,link_seed")
      .eq("username", name)
      .single();
    if (!r) return deny();
    let secret = password;
    if (r.link_seed) {
      if (
        typeof linkKey !== "string" ||
        !/^[a-f0-9]{64}$/.test(linkKey) ||
        !/^\d{4}$/.test(password)
      )
        return deny();
      const { data: grant } = await admin
        .from("kupa_personal_links")
        .select("pin_proof,enabled")
        .eq("username", name)
        .single();
      if (
        !grant?.enabled ||
        !sameProof(
          await digest("kupa-link-v1:" + linkKey + ":" + password),
          grant.pin_proof,
        )
      )
        return deny();
      // A different high-entropy credential per person. The PIN is never used as an Auth password.
      secret =
        "Aa1!" +
        (await digest("kupa-internal-v1:" + r.login_id + ":" + r.link_seed));
    } else if (
      linkKey !== undefined ||
      password.length < 8 ||
      (r.activation_code &&
        (typeof code !== "string" || code.trim() !== r.activation_code))
    )
      return deny();
    const email = r.login_id + "@kupa.invalid";
    if (r.activation_code) {
      await admin.auth.admin.createUser({
        email,
        password: secret,
        email_confirm: true,
        user_metadata: { full_name: name },
      });
    }
    const auth = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
    const {
      data: { session },
    } = await auth.auth.signInWithPassword({ email, password: secret });
    if (!session) return deny();
    const { error } = await auth.rpc("kupa_access");
    if (error) return deny();
    return Response.json(
      {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return deny();
  }
});
