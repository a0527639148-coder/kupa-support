import { JSDOM } from "jsdom";
import { zipSync, strToU8 } from "fflate";
import { preview, mountBartler } from "./bartler.mjs";
import assert from "node:assert/strict";
const { window } = new JSDOM("<main></main>");
Object.assign(globalThis, {
  document: window.document,
  DOMParser: window.DOMParser,
  confirm: () => true,
});
const file = new File(
  [
    zipSync({
      "xl/workbook.xml": strToU8("<workbook/>"),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>',
      ),
      "xl/sharedStrings.xml": strToU8(
        "<sst><si><t>בדיקה &lt;script&gt;</t></si></sst>",
      ),
    }),
  ],
  "sample.XLSX",
);
const box = await preview(file);
assert.match(box.textContent, /בדיקה/);
assert.equal(box.querySelector("script"), null);
await assert.rejects(preview(new Blob(["invalid"])));
const host = document.querySelector("main");
let state = {
    status: "waiting",
    version: 1,
    expected: 1,
    events: [],
    role: "office",
  },
  locked = false,
  stored;
const client = {
  auth: { getUser: () => ({ data: { user: { id: "mock" } } }) },
  storage: {
    from: (name) => {
      assert.equal(name, "bartler-receipts");
      return {
        upload: (path, blob, options) => {
          assert.equal(options.upsert, false);
          assert.match(path, /^5787-05\/mock\//);
          stored = blob;
          return {};
        },
        download: () => ({ data: stored }),
      };
    },
  },
  rpc: (fn, args) => {
    assert.equal(args.k, "5787-05");
    if (args.op === "upload")
      state.events = [
        { action: "upload", path: args.file_path, filename: args.original },
      ];
    if (args.op === "close") state.status = "closed";
    return { data: state };
  },
};
await mountBartler(host, client, "5787-05", "שבט תשפ״ז", (x) => (locked = x));
const input = host.querySelector("input");
Object.defineProperty(input, "files", { value: [file] });
await input.onchange();
assert.equal(stored, file);
assert.match(host.textContent, /sample.XLSX/);
const click = (label) =>
  [...host.querySelectorAll("button")]
    .find((x) => x.textContent === label)
    .onclick();
await click("צפייה");
assert.match(host.textContent, /בדיקה/);
await click("אישור האסמכתה וסגירת החודש");
assert.ok(locked);
assert.doesNotMatch(host.textContent, /פתיחה מחדש/);
console.log("UI upload, preview, close and role checks passed");
