import { build } from "esbuild";
import { writeFileSync } from "node:fs";
await build({
  entryPoints: ["main.mjs"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
});
writeFileSync(
  "dist/index.html",
  `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>קופה של צדקה</title>
<style>
*{box-sizing:border-box}body{background:#f3f6f6;color:#163345;font:17px/1.6 Arial;margin:0}header{background:#103748;color:white;padding:20px max(5%,calc(50% - 560px));display:flex;align-items:center;gap:15px}header b{margin-inline-end:auto}main{width:min(1120px,94%);margin:32px auto}section,form{background:white;border:1px solid #dce5e6;border-radius:16px;margin:16px 0;padding:22px;overflow:auto}form{max-width:430px;margin:9vh auto}input,button,select{font:inherit;padding:9px 14px;border:1px solid #aabfc5;border-radius:9px;max-width:100%;margin:4px}button{cursor:pointer;color:white;background:#006b62;border-color:#006b62}button:hover{background:#07524f}button:disabled{opacity:.55}label{display:inline-grid;margin:4px;font-size:15px}form input,form button,form label{width:100%;margin:6px 0}table{border-collapse:collapse;width:100%;white-space:nowrap}td,th{text-align:right;border-bottom:1px solid #dce5e6;padding:10px}th{background:#edf5f5}h1,h2,h3{margin:0 0 15px}h1{font-size:28px}strong{color:#006b62}#notice{color:#9b391a;background:#fff6ed;padding:8px;position:sticky;top:0;z-index:2}#notice:empty{display:none}small{display:block;color:#45626d}fieldset{border:none;margin:0;padding:0;min-width:0}td input{max-width:135px}
@media print{body *{visibility:hidden}#monthly-report-print,#monthly-report-print *,#user-admin-report,#user-admin-report *{visibility:visible}#monthly-report-print,#user-admin-report{position:absolute;top:0;left:0;width:100%;overflow:visible}#user-admin-report button{display:none}#user-admin-report td,#user-admin-report th{font-size:11px;padding:4px}table{white-space:normal}}
</style><header><b>קופה של צדקה · משכנות יעקב</b></header><main><div id="notice" role="status"></div><article>מתחבר…</article></main><script src="./app.js" defer></script></html>`,
);
writeFileSync(
  "dist/_headers",
  `/*
  Cache-Control: no-store
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'
`,
);

import { copyFileSync } from "node:fs";
copyFileSync("worker.mjs", "dist/_worker.js");

copyFileSync("systems.html", "dist/systems.html");
copyFileSync("maaser.html", "dist/maaser.html");
copyFileSync("kupa-logo.webp", "dist/kupa-logo.webp");

copyFileSync("maaser.js", "dist/maaser.js");
