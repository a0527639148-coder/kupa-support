import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { build } from "esbuild";
await import("./build.mjs");
const html = readFileSync("dist/index.html", "utf8");
const { window } = new JSDOM(html, {
  url: "https://example.org/support/",
  runScripts: "outside-only",
});
Object.assign(window, {
  fetch,
  Headers,
  Request,
  Response,
  TextEncoder,
  TextDecoder,
  structuredClone,
});
window.eval(readFileSync("dist/app.js", "utf8"));
await new Promise((r) => setTimeout(r, 100));
assert.ok(
  window.document.querySelector("form input[autocomplete=username]"),
  window.document.body.textContent,
);
window.close();
const built = await build({
  entryPoints: ["main.mjs"],
  bundle: true,
  write: false,
  plugins: [
    {
      name: "fake",
      setup(b) {
        b.onResolve({ filter: /^@supabase/ }, () => ({
          path: "mock",
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const createClient=()=>window.mock",
        }));
      },
    },
  ],
});
for (const role of ["office", "manager", "supplier"]) {
  const { window: w } = new JSDOM(html, {
    url: "https://example.org/support/",
    runScripts: "outside-only",
  });
  w.mock = {
    auth: {
      getSession: () => ({ data: { session: {} } }),
      onAuthStateChange() {},
    },
    storage: { from: () => ({}) },
    rpc: (name, args) => ({
      data:
        name === "kupa_access"
          ? role
          : name === "bartler_month"
            ? { role, events: [], status: "preparing" }
            : {
                history: ["5787-05"],
                read: { rows: [{ last: "בדיקה" }], rev: 1 },
                search: [{ key:"resident-1", full:"דוגמה בדיקה", first:"דוגמה",last:"בדיקה",phone:"0500000010",id:"123456782" }],
              }[args.op],
    }),
  };
  w.eval(built.outputFiles[0].text);
  await new Promise((r) => setTimeout(r, 30));
  const body = w.document.body.textContent;
  if (
    role === "supplier" ||
    (role === "manager" && w.document.title.includes("תושבי"))
  )
    assert.match(body, /אין לחשבון/);
  else {
    assert.match(
      body +
        Array.from(w.document.querySelectorAll("input"), (x) => x.value).join(
          "",
        ),
      /בדיקה/,
    );
    if (w.document.title.includes("נתמכים")) assert.match(body, /שבט תשפ״ז/);
    assert.match(body,/דוחות חודשיים/);
    if(role==="office"){
      const query=[...w.document.querySelectorAll("label")].find(l=>l.textContent==="חיפוש תושב במאגר").querySelector("input");
      query.value="בדיקה";
      const click=label=>[...w.document.querySelectorAll("button")].find(b=>b.textContent===label).click();
      click("חיפוש תושב");await new Promise(r=>setTimeout(r,20));
      click("הוספה לחודש");await new Promise(r=>setTimeout(r,20));
      assert.ok([...w.document.querySelectorAll("input")].some(x=>x.value==="דוגמה"));
      assert.ok([...w.document.querySelectorAll("input")].some(x=>x.value==="0500000010"));
      assert.match(w.document.body.textContent,/דיגיטלי/);
    }
  }
  w.close();
}
console.log("Built login and role screens passed");
