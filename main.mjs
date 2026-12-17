import { mountBartler } from "./bartler.mjs";
import { createClient } from "@supabase/supabase-js";
const base = location.pathname.startsWith("/support/") ? "/support/" : "/";
const client = createClient(location.origin + base + "api", "local-proxy", {
  auth: { storage: sessionStorage, storageKey:"kupa-support-session", detectSessionInUrl: false },
});
const root = document.querySelector("article"),
  notice = document.querySelector("#notice");
function el(tag, text, parent) {
  const x = document.createElement(tag);
  if (text != null) x.textContent = text;
  parent?.append(x);
  return x;
}
function field(parent, label, value = "", type = "text") {
  const x = el("input", null, el("label", label, parent));
  x.type = type;
  x.value = value ?? "";
  return x;
}
function action(parent, label, fn) {
  const x = el("button", label, parent);
  x.type = "button";
  x.onclick = () => run(fn, x);
  return x;
}
async function run(fn, x) {
  if (x?.disabled) return;
  if (x) x.disabled = true;
  notice.textContent = "";
  try {
    await fn();
  } catch (e) {
    notice.textContent = /[א-ת]/.test(e.message)
      ? e.message
      : "הפעולה נכשלה. בדקו את החיבור וההרשאות ונסו שוב.";
  } finally {
    if (x) x.disabled = false;
  }
}
async function api(op, k = "", v = 0, p = {}) {
  const { data, error } = await client.rpc("foodSupport_api", { op, k, v, p });
  if (error) throw error;
  return data;
}
function table(parent, headers) {
  const t = el("table", null, parent),
    row = t.createTHead().insertRow();
  for (const h of headers) el("th", h, row);
  return t.createTBody();
}
function login() {
  root.replaceChildren();
  const f = el("form", null, root);
  el("h1", title, f);
  el("small", "כניסה לצוות מורשה בלבד", f);

  const user = field(f, "שם משתמש");
  user.required = true;
  user.autocomplete = "username";
  const password = field(f, "סיסמה אישית", "", "password");
  password.required = true;
  password.autocomplete = "current-password";
  const details = el("details", null, f);
  el("summary", "כניסה ראשונה", details);
  el(
    "small",
    "בחרו סיסמה אישית בת 8 תווים לפחות בשדה הסיסמה והזינו כאן את קוד ההפעלה.",
    details,
  );
  const code = field(details, "קוד הפעלה אישי", "", "password");
  code.autocomplete = "one-time-code";
  const b = el("button", "כניסה", f);
  f.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await fetch(base + "api/functions/v1/kupa-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: user.value.trim(),
          password: password.value,
          code: code.value.trim(),
        }),
      });
      if (!res.ok)
        throw Error(
          "לא ניתן להיכנס. יש לבדוק את השם, הסיסמה וקוד ההפעלה בכניסה הראשונה.",
        );
      const { error } = await client.auth.setSession(await res.json());
      if (error) throw error;
      await start();
    }, b);
  };
}
async function start() {
  document.title = title;
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) return login();
  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      root.replaceChildren();
      location.replace(base);
    }
  });
  action(document.querySelector("header"), "יציאה", async () => {
    root.replaceChildren();
    await client.auth.signOut({ scope: "local" });
    location.replace(base);
  });
  root.replaceChildren();
  const { data: role, error } = await client.rpc("kupa_access");
  if (error || !allowed.includes(role))
    throw Error("אין לחשבון הרשאה למסך זה. יש לפנות להנהלה.");
  el("h1", title, root);
  await screen(role);
}
const title = "ניהול נתמכים",
  allowed = ["office", "manager"];
function label(k) {
  const [year, m] = k.split("-").map(Number);
  const months = [
    "תשרי",
    "חשוון",
    "כסלו",
    "טבת",
    "שבט",
    "אדר",
    "ניסן",
    "אייר",
    "סיוון",
    "תמוז",
    "אב",
    "אלול",
  ];
  if ((7 * year + 1) % 19 < 7) months.splice(5, 1, "אדר א׳", "אדר ב׳");
  if (!months[m - 1]) throw Error("חודש לא תקין לשנה זו");
  let n = year % 1000,
    s = "";
  for (const [value, letter] of [
    [400, "ת"],
    [300, "ש"],
    [200, "ר"],
    [100, "ק"],
    [90, "צ"],
    [80, "פ"],
    [70, "ע"],
    [60, "ס"],
    [50, "נ"],
    [40, "מ"],
    [30, "ל"],
    [20, "כ"],
    [16, "טז"],
    [15, "טו"],
    [10, "י"],
    [9, "ט"],
    [8, "ח"],
    [7, "ז"],
    [6, "ו"],
    [5, "ה"],
    [4, "ד"],
    [3, "ג"],
    [2, "ב"],
    [1, "א"],
  ]) {
    while (n >= value) {
      s += letter;
      n -= value;
    }
  }
  return months[m - 1] + " " + s.slice(0, -1) + "״" + s.slice(-1);
}
async function screen(role) {
  const office = role === "office",
    history = await api("history");
  const bar = el("section", null, root),
    select = el("select", null, bar),
    panel = el("div", null, root);
  select.setAttribute("aria-label", "בחירת חודש");
  for (const k of history) el("option", label(k), select).value = k;
  const open = action(bar, "פתיחת חודש", () => loadMonth(select.value));
  open.disabled = !history.length;
  if (office) {
    const year = field(
        bar,
        "שנה עברית",
        history[0]?.split("-")[0] || 5787,
        "number",
      ),
      month = el("select", null, bar);
    function options() {
      month.replaceChildren();
      for (let i = 1; i <= 13; i++) {
        const k = year.value + "-" + String(i).padStart(2, "0");
        try {
          el("option", label(k), month).value = k;
        } catch {}
      }
    }
    year.oninput = options;
    options();
    action(bar, "עבודה בחודש הנבחר", () => {
      if (!/^5\d{3}-\d{2}$/.test(month.value)) throw Error("שנה לא תקינה");
      return loadMonth(month.value);
    });
  }
  let dirty = false,
    serial = 0;
  window.addEventListener("beforeunload", (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  async function loadMonth(k) {
    if (dirty && !confirm("לעבור חודש ולוותר על שינויים שטרם נשמרו?")) return;
    const request = ++serial;
    panel.inert = true;
    let data;
    try {
      data = await api("read", k);
    } finally {
      if (serial === request) panel.inert = false;
    }
    if (request !== serial) return;
    if (!data && !office) throw Error("החודש אינו זמין");
    dirty = false;
    panel.replaceChildren();
    const d = data || { rev: 0, rows: [], approved: false };
    const wrap = el("section", null, panel),
      heading = el("h2", label(k), wrap);
    const summary = el("strong", null, wrap),
      editor = el("fieldset", null, wrap),
      receipts = el("div", null, panel);
    const rows = d.rows || [];
    const editable = office && !d.approved;
    const grid = el("div", null, editor);
    grid.style.overflow = "auto";
    const redraw = () => {
      grid.replaceChildren();
      summary.textContent =
        (d.approved ? "מאושר" : "בהכנה") +
        " · " +
        rows.length +
        " נתמכים · " +
        rows
          .reduce((a, r) => a + Number(r.amount || 0), 0)
          .toLocaleString("he-IL") +
        " ₪";
      const t = table(grid, [
        "שם משפחה",
        "שם פרטי",
        "טלפון",
        "סוג",
        "סכום",
        ...(editable ? ["תעודת זהות", "אימות יש", ""] : []),
      ]);
      for (const r of rows) {
        const row = t.insertRow();
        for (const key of [
          "last",
          "first",
          "phone",
          "type",
          "amount",
          ...(editable ? ["id", "club"] : []),
        ]) {
          const cell = row.insertCell();
          if (!editable) {
            cell.textContent = r[key] ?? "";
            continue;
          }
          const x = el(key === "type" ? "select" : "input", null, cell);
          x.setAttribute("aria-label", key);
          if (key === "type")
            for (const v of ["D", "P"]) el("option", v, x).value = v;
          if (key === "club") {
            x.type = "checkbox";
            x.checked = r.club === "yes";
          } else x.value = r[key] ?? "";
          if (key === "amount") x.type = "number";
          x.oninput = () => {
            dirty = true;
            r[key] =
              key === "club"
                ? x.checked
                  ? "yes"
                  : "no"
                : key === "amount"
                  ? Number(x.value)
                  : x.value;
          };
          if (key === "amount") x.onchange = () => redraw();
        }
        if (editable)
          action(row.insertCell(), "הסרה", () => {
            if (confirm("להסיר מהרשימה החודשית?")) {
              rows.splice(rows.indexOf(r), 1);
              dirty = true;
              redraw();
            }
          });
      }
    };
    redraw();
    async function save(approved) {
      if (
        !confirm(
          (approved
            ? "לאשר את ההזמנה עבור "
            : d.approved
              ? "להחזיר להכנה את "
              : "לשמור את ") +
            label(k) +
            "?",
        )
      )
        return;
      panel.inert = bar.inert = true;
      try {
        await api("save", k, d.rev, { ...d, approved, rows });
        dirty = false;
        if (!history.includes(k)) {
          history.unshift(k);
          el("option", label(k), select).value = k;
          open.disabled = false;
        }
        select.value = k;
        await loadMonth(k);
      } finally {
        panel.inert = bar.inert = false;
      }
    }
    if (editable) {
      action(editor, "הוספת נתמך", () => {
        rows.push({ uid: crypto.randomUUID(), type: "P", amount: 0 });
        dirty = true;
        redraw();
        grid.querySelector("tbody tr:last-child input")?.focus();
      });
      action(editor, "שמירת טיוטה", () => save(false));
      action(editor, "אישור הזמנה", () => save(true));
    } else if (office) action(editor, "החזרה להכנה", () => save(false));
    if (data) {
      editor.disabled = true;
      await mountBartler(
        receipts,
        client,
        k,
        label(k),
        (locked) => (editor.disabled = locked),
      );
    }
  }
  if (history.length) await loadMonth(history[0]);
  else el("p", "אין חודשים זמינים להצגה", panel);
}
run(start);
