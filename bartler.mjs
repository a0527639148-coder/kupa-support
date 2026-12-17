import { unzipSync, strFromU8 } from "fflate";
const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const labels = {
  preparing: "בהכנה",
  ready: "מוכן לטעינה לברטלר",
  waiting: "ממתין לאסמכתה מברטלר",
  closed: "הסתיים בהצלחה",
};
const actions = {
  loaded: "בוצעה טעינה לברטלר",
  upload: "הועלתה אסמכתה",
  close: "החודש נסגר",
  reopen: "החודש נפתח מחדש",
  reset: "נתוני החודש השתנו",
};
function element(tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
}
// Read worksheet values locally. Never evaluate formulas or load external links.
export async function preview(blob) {
  if (!blob.size || blob.size > 10485760) throw Error("size");
  let budget = 24000000;
  const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter(f) {
      if (
        !/^xl\/(workbook|sharedStrings|worksheets\/sheet\d+)\.xml$/.test(f.name)
      )
        return false;
      budget -= f.originalSize;
      if (budget < 0) throw Error("size");
      return true;
    },
  });
  const parse = (name) => {
    const xml = strFromU8(zip[name]);
    if (/<!DOCTYPE/i.test(xml)) throw Error("invalid");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("invalid");
    return doc;
  };
  const sheets = Object.keys(zip)
    .filter((n) => n.startsWith("xl/worksheets/"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!sheets.length || !parse("xl/workbook.xml").querySelector("workbook"))
    throw Error("invalid");
  const strings = zip["xl/sharedStrings.xml"]
    ? Array.from(
        parse("xl/sharedStrings.xml").querySelectorAll("si"),
        (x) => x.textContent,
      )
    : [];
  const box = element("section");
  box.style.cssText = "overflow:auto;max-height:60vh";
  box.append(
    element(
      "p",
      "תצוגת ערכים בלבד, עד 200 שורות ו־40 תאים בכל שורה. לקובץ המלא יש לבחור בהורדה.",
    ),
  );
  for (const name of sheets) {
    const table = element("table");
    box.append(element("h4", name.split("/").pop().replace(".xml", "")), table);
    for (const row of Array.from(
      parse(name).querySelectorAll("sheetData row"),
    ).slice(0, 200)) {
      const tr = table.insertRow();
      for (const c of Array.from(row.querySelectorAll("c")).slice(0, 40)) {
        const v =
          c.querySelector("v")?.textContent ??
          c.querySelector("is")?.textContent ??
          "";
        const td = tr.insertCell();
        td.style.cssText = "border:1px solid #ddd;padding:5px;white-space:pre";
        td.textContent =
          (c.getAttribute("r") || "") +
          " · " +
          (c.getAttribute("t") === "s" ? (strings[Number(v)] ?? "") : v);
      }
    }
  }
  return box;
}
async function result(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
// Mount inside the existing monthly screen on every period or session change.
export async function mountBartler(
  host,
  client,
  period,
  hebrewLabel,
  onLock = () => {},
) {
  const root = element("section"),
    body = element("div"),
    notice = element("p"),
    viewer = element("div");
  root.dir = "rtl";
  root.style.cssText =
    "padding:1rem;border:1px solid #ccdada;border-radius:12px;line-height:1.7";
  notice.setAttribute("role", "status");
  root.append(
    element("h3", "אסמכתאות מברטלר · " + hebrewLabel),
    notice,
    body,
    viewer,
  );
  host.replaceChildren(root);
  const bucket = client.storage.from("bartler-receipts");
  const rpc = (args) =>
    result(client.rpc("bartler_month", { k: period, ...args }));
  let busy = false;
  function button(parent, label, fn) {
    const b = element("button", label);
    b.type = "button";
    b.style.cssText = "margin:4px;padding:.45rem .8rem;cursor:pointer";
    b.onclick = async () => {
      if (busy || !host.contains(root)) return;
      busy = true;
      body.inert = true;
      notice.textContent = "נא להמתין…";
      try {
        await fn();
        notice.textContent = "";
      } catch {
        notice.textContent =
          "הפעולה לא אומתה. יש לרענן ולבדוק את היסטוריית החודש לפני ניסיון נוסף.";
      } finally {
        busy = false;
        body.inert = false;
      }
    };
    parent.append(b);
  }
  async function refresh() {
    viewer.replaceChildren();
    const state = await rpc({ op: "read" });
    if (!host.contains(root)) return;
    const { status, version, expected, role, events } = state;
    const latest = events[0];
    onLock(status === "closed");
    const change = async (op, extra = {}) => {
      await rpc({ op, expected, version, ...extra });
      await refresh();
    };
    body.replaceChildren(element("strong", labels[status]));
    button(body, "רענון", refresh);
    const controls = element("div");
    body.append(controls);
    if (status === "ready")
      button(controls, "אישור ביצוע הטעינה לברטלר", async () => {
        if (confirm("האם הטעינה לברטלר בוצעה עבור " + hebrewLabel + "?"))
          await change("loaded");
      });
    if (status === "waiting") {
      const input = element("input");
      input.type = "file";
      input.accept = ".xlsx";
      input.hidden = true;
      controls.append(input);
      button(controls, "העלאת אסמכתה מברטלר", () => input.click());
      input.onchange = async () => {
        const file = input.files[0];
        input.value = "";
        if (!file || busy || !host.contains(root)) return;
        busy = true;
        body.inert = true;
        notice.textContent = "בודק את הקובץ…";
        try {
          if (!/\.xlsx$/i.test(file.name)) throw Error();
          await preview(file);
        } catch {
          notice.textContent =
            "נדרש קובץ XLSX תקין עד 10 מגה־בייט שניתן להציג.";
          busy = false;
          body.inert = false;
          return;
        }
        try {
          if (
            !host.contains(root) ||
            !confirm("לשייך את " + file.name + " לחודש " + hebrewLabel + "?")
          ) {
            notice.textContent = "";
            return;
          }
          notice.textContent = "מעלה אסמכתה…";
          const { user } = await result(client.auth.getUser());
          const path =
            period + "/" + user.id + "/" + crypto.randomUUID() + ".xlsx";
          await result(
            bucket.upload(path, file, {
              contentType: mime,
              upsert: false,
              cacheControl: "0",
            }),
          );
          await change("upload", { file_path: path, original: file.name });
          notice.textContent = "האסמכתה נשמרה. יש לבדוק אותה ולאשר סגירה.";
        } catch {
          notice.textContent =
            "שמירת האסמכתה לא אומתה. יש לרענן ולבדוק את ההיסטוריה.";
        } finally {
          busy = false;
          body.inert = false;
        }
      };
      if (latest?.action === "upload")
        button(controls, "אישור האסמכתה וסגירת החודש", async () => {
          if (
            confirm(
              "לאשר את " + latest.filename + " ולנעול את " + hebrewLabel + "?",
            )
          )
            await change("close", { file_path: latest.path });
        });
    }
    if (status === "closed" && role === "manager")
      button(controls, "פתיחה מחדש", async () => {
        const why = prompt(
          "מדוע לפתוח מחדש את " + hebrewLabel + "? הסיבה תישמר בהיסטוריה.",
        )?.trim();
        if (why) await change("reopen", { why });
      });
    body.append(element("h4", "היסטוריית החודש"));
    const list = element("ol");
    body.append(list);
    if (!events.length) body.append(element("p", "טרם נרשמו פעולות בברטלר"));
    for (const e of events) {
      const date = new Date(e.happened).toLocaleString("he-IL", {
        timeZone: "Asia/Jerusalem",
      });
      const item = element(
        "li",
        [actions[e.action], date, e.username, e.filename, e.reason]
          .filter(Boolean)
          .join(" · "),
      );
      list.append(item);
      if (e.action !== "upload") continue;
      button(item, "צפייה", async () => {
        const file = await result(bucket.download(e.path));
        const content = await preview(file);
        viewer.replaceChildren(element("h4", e.filename));
        button(viewer, "סגירת תצוגה", () => viewer.replaceChildren());
        viewer.append(content);
        viewer.scrollIntoView?.();
      });
      button(item, "הורדה", async () => {
        const file = await result(bucket.download(e.path));
        if (!host.contains(root)) return;
        const a = element("a");
        a.href = URL.createObjectURL(file);
        a.download = e.filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      });
    }
  }
  try {
    await refresh();
  } catch {
    notice.textContent = "לא ניתן לטעון את החודש. יש לבדוק את ההרשאות והחיבור.";
    button(body, "ניסיון נוסף", refresh);
  }
}
