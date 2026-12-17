import worker from "./worker.mjs";
import assert from "node:assert/strict";
const env = { SUPABASE_PUBLISHABLE_KEY: "mock" };
const run = (path) =>
  worker.fetch(
    new Request("https://example.org/api/" + path, {
      method: "POST",
      headers: { authorization: "Bearer local-proxy" },
    }),
    env,
  );
assert.equal((await run("rest/v1/person")).status, 403);
assert.equal((await run("storage/v1/object/other")).status, 403);
global.fetch = async (url, options) => {
  assert.equal(options.headers.get("apikey"), "mock");
  assert.equal(options.headers.has("authorization"), false);
  assert.equal(new URL(url).pathname, "/functions/v1/kupa-login");
  return Response.json({});
};
assert.equal((await run("functions/v1/kupa-login")).status, 200);
console.log("Proxy policy passed");
