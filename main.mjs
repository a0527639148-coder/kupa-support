import {summarize,routeLabel,reportRows,xlsx,fromResident} from "./reports.mjs";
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
  user.setAttribute("list","kupa-users");
  const names=el("datalist",null,f); names.id="kupa-users";
  for(const name of ["יעקב","שמעון","אסתר","פרוש","דוד","אורח"]) el("option",name,names).value=name;
  const password = field(f, "סיסמה אישית", "", "password");
  password.required = true;
  password.autocomplete = "current-password";
  const details = el("details", null, f); details.hidden=true; user.addEventListener("input",()=>{details.hidden=user.value.trim()!=="ברטלר"});
  el("summary", "כניסה ראשונה", details);
  el(
    "small",
    "בחרו סיסמה אישית בת 8 תווים לפחות בשדה הסיסמה והזינו כאן את קוד ההפעלה.",
    details,
  );
  const code = field(details, "קוד הפעלה אישי", "", "password");
  code.autocomplete = "one-time-code";
  const b = el("button", "כניסה", f);
  const brand = el("div", null, f);
  brand.style.cssText = "text-align:center;margin-top:18px";
  const brandLink = el("a", null, brand);
  brandLink.href = "https://kupa-support.pages.dev/systems.html";
  brandLink.style.cssText = "display:inline-block;color:#006b62;text-decoration:none";
  const brandImg = el("img", null, brandLink);
  brandImg.src = "/kupa-logo.webp";
  brandImg.alt = "לוגו קופה של צדקה";
  brandImg.width = 104;
  brandImg.height = 104;
  brandImg.style.cssText = "display:block;width:104px;height:104px;object-fit:contain;margin:0 auto 6px";
  el("span", "כל מערכות הקופה", brandLink);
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
      const result = await res.json();
      if(result.guest){root.innerHTML="<section class=\"stat\" style=\"max-width:640px;margin:8vh auto;padding:24px;border:1px solid #dce5e6;border-radius:12px;background:white\"><h1>מצב אורח — הדגמה</h1><p>נתונים לדוגמה בלבד. אין גישה לנתונים אמיתיים או אפשרות לשנותם.</p><ul><li>משפחה לדוגמה</li><li>תמיכה כללית</li><li>₪100</li><li>דוגמה בלבד</li></ul><button type=\"button\" id=\"guest-exit\">חזרה לכניסה</button></section>";document.querySelector("#guest-exit").onclick=()=>login();return;}
      const { error } = await client.auth.setSession(result);
      if (error) throw error;
      await start();
    }, b);
  };
}
function gematriaCode(name) {
 const letters="אבגדהוזחטיכלמנסעפצקרשת";
 return [...name].map(ch=>{const i=letters.indexOf(({"ך":"כ","ם":"מ","ן":"נ","ף":"פ","ץ":"צ"})[ch]||ch);return i>=0?String(i%9+1):/\d/.test(ch)?ch:"";}).join("");
}
async function userAdmin() {
 const call=async(op,record={})=>{const {data,error}=await client.rpc("kupa_users_admin",{p_operation:op,p_user:record});if(error)throw error;return data;};
 const records=await call("list");
 root.replaceChildren();
 el("h1","ניהול משתמשים מרכזי — מנהל־על",root);
 const nav=el("div",null,root);action(nav,"חזרה לניהול נתמכים",async()=>{location.href=base;});action(nav,"הדפסת דוח הרשאות",async()=>{window.print();});
 const f=el("form",null,root);const heading=el("h2","הוספת משתמש",f);
 const user=field(f,"שם משתמש");user.required=true;
 const code=field(f,"קוד גימטרייה");code.required=true;code.inputMode="numeric";
 const password=field(f,"סיסמה חדשה (השאר ריק אם לא משתנה)","","text");password.autocomplete="new-password";
 const makeSelect=(label,choices)=>{const sel=el("select",null,el("label",label,f));for(const [v,t] of choices){const o=el("option",t,sel);o.value=v;}return sel;};
 const mode=makeSelect("הרשאה כללית",[["office","עובד משרד"],["guest","אורח"],["none","ללא גישה"]]);
 const clothing=makeSelect("מלבושי כבוד — חריגה",[["","כמו ההרשאה הכללית"],["worker","מוכר"],["manager","מנהל"],["super_admin","מנהל־על"]]);
 const wine=makeSelect("מיץ ענבים — חריגה",[["","כמו ההרשאה הכללית"],["seller","מוכר"],["office","עובד משרד"]]);
 const active=el("input",null,el("label","משתמש פעיל",f));active.type="checkbox";active.checked=true;
 let editing=false;
 const reset=()=>{f.reset();editing=false;user.readOnly=false;heading.textContent="הוספת משתמש";code.value="";password.value="";mode.value="office";active.checked=true;};
 user.oninput=()=>{if(!editing)code.value=gematriaCode(user.value);};
 action(f,"צור סיסמה חדשה",async()=>{const random=Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,"0")).join("");password.value=(code.value||gematriaCode(user.value))+"-"+random;});
 const save=el("button","שמירה",f);
 action(f,"משתמש חדש",async()=>reset());
 f.onsubmit=e=>{e.preventDefault();run(async()=>{await call("save",{username:user.value,user_code:code.value,default_access:mode.value,clothing_role:clothing.value,wine_role:wine.value,enabled:active.checked,password:password.value});if(password.value)alert("הסיסמה החדשה: "+password.value+" — שמור אותה למסירה למשתמש.");await userAdmin();},save);};
 const body=table(root,["משתמש","קוד","תושבים","נתמכים","הגרלות","מיץ ענבים","מלבושי כבוד","פעיל","מנהל מערכת","פעולה"]);
 for(const r of records){const row=body.insertRow();const label={office:"עובד משרד",guest:"אורח",none:"ללא גישה",worker:"מוכר",seller:"מוכר",manager:"מנהל",super_admin:"מנהל־על"};const common=label[r.default_access]||"ללא גישה";const clothingRole=r.clothing_role||(["יעקב","פרוש"].includes(r.username)?"super_admin":r.default_access==="office"?"manager":r.default_access);for(const v of [r.username,r.user_code||"—",common,common,common,label[r.wine_role]||common,label[clothingRole]||common,r.enabled?"כן":"לא",r.sudo?"SUDO":"—"])el("td",v,row);
 const cell=el("td",null,row);
 action(cell,"עריכה",async()=>{editing=true;heading.textContent="עריכת "+r.username;user.value=r.username;user.readOnly=true;code.value=r.user_code||gematriaCode(r.username);password.value="";mode.value=r.default_access;clothing.value=r.clothing_role||"";wine.value=r.wine_role||"";active.checked=r.enabled;f.scrollIntoView({block:"start"});});
 if(!["יעקב","פרוש"].includes(r.username))action(cell,r.enabled?"הסרה / השבתה":"הפעלה מחדש",async()=>{if(!confirm(r.enabled?"להשבית את המשתמש?":"להפעיל את המשתמש?"))return;await call("save",{...r,enabled:!r.enabled});await userAdmin();});
 }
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
  const sudo=await client.rpc("kupa_users_admin",{p_operation:"list"});if(!sudo.error){action(document.querySelector("header"),"ניהול משתמשים",async()=>{location.href=base+"?users=1";});if(new URLSearchParams(location.search).get("users")==="1"){await userAdmin();return;}}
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
    const reports = el("section", null, panel);
    el("h3", "דוחות חודשיים", reports);
    const reportSelect = el("select", null, reports);
    reportSelect.setAttribute("aria-label", "בחירת דוח");
    for (const [value,name] of [["all","כל הנתמכים"],["physical","מקבלי כרטיסים פיזיים"],["done","אישורי טעינה"],["missing","פרטים חסרים"],["cards","הזמנת כרטיסים לפי ערך"],["order","סיכום הזמנה"],...(office?[["digital","טיוטת קובץ טעינה דיגיטלית לבדיקה"]]:[])]) el("option",name,reportSelect).value=value;
    const reportOutput = el("div", null, reports);
    reportOutput.id="monthly-report-print";
    const makeReport = () => {
      if(dirty) throw Error("יש לשמור את החודש לפני הפקת דוח");
      return reportRows(reportSelect.value,d);
    };
    const showReport=()=>{const [head,...data]=makeReport();reportOutput.replaceChildren();el("h4",label(k)+" · "+reportSelect.selectedOptions[0].textContent,reportOutput);const t=table(reportOutput,head);for(const line of data){const tr=t.insertRow();for(const value of line)tr.insertCell().textContent=value;}};
    action(reports,"הצגת דוח",showReport);
    action(reports,"הדפסה / PDF",()=>{showReport();window.print();});
    action(reports,"Excel",()=>{const blob=new Blob([xlsx(makeReport())],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});const a=el("a");a.href=URL.createObjectURL(blob);a.download=k+"-"+reportSelect.value+".xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);});
    if(office)el("small","קובץ הטעינה הוא טיוטת בדיקה בלבד; פורמט ברטלר טרם אומת.",reports);
    const editable = office && !d.approved;
    const grid = el("div", null, editor);
    grid.style.overflow = "auto";
    const redraw = () => {
      grid.replaceChildren();
      reportOutput.replaceChildren();
      const totals=summarize(d);
      summary.textContent=(d.approved?"מאושר":"בהכנה")+" · דיגיטלי: "+totals.digital.length+" / "+totals.digitalTotal.toLocaleString("he-IL")+" ₪ · פיזי: "+totals.physical.length+" / "+totals.physicalTotal.toLocaleString("he-IL")+" ₪ · סך שורות: "+totals.total.toLocaleString("he-IL")+" ₪ · כרטיסים: "+totals.physicalCards+" / "+totals.cardTotal.toLocaleString("he-IL")+" ₪"+(totals.cardTotal!==totals.physicalTotal?" · פער בהזמנת כרטיסים – יש לבדוק":"");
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
            cell.textContent = key==="type"?routeLabel(r[key]):r[key] ?? "";
            continue;
          }
          const x = el(key === "type" ? "select" : "input", null, cell);
          x.setAttribute("aria-label", key);
          if (key === "type")
            for (const v of ["D", "P"]) el("option", routeLabel(v), x).value = v;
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
      const cardArea=el("section",null,editor);
      el("h3","הזמנת כרטיסים פיזיים לפי ערכים",cardArea);
      const cardList=el("div",null,cardArea);
      const value=field(cardArea,"ערך כרטיס","", "number"), qty=field(cardArea,"כמות","", "number");
      const renderCards=()=>{
        cardList.replaceChildren();
        const t=table(cardList,["ערך כרטיס","כמות","סכום",""]);
        for(const [v,q] of Object.entries(d.cards||{})){
          const tr=t.insertRow();for(const x of [v,q,Number(v)*Number(q)])tr.insertCell().textContent=x;
          action(tr.insertCell(),"הסרה",()=>{if(confirm("להסיר את ערך הכרטיס מההזמנה?")){delete d.cards[v];dirty=true;renderCards();redraw();}});
        }
      };
      action(cardArea,"עדכון כמות לערך",()=>{
        const v=Number(value.value),q=Number(qty.value);
        if(!Number.isSafeInteger(v)||v<=0||!Number.isSafeInteger(q)||q<=0)throw Error("יש להזין ערך חיובי וכמות שלמה חיובית");
        d.cards={...(d.cards||{}),[String(v)]:q};dirty=true;renderCards();redraw();
      });
      renderCards();
      const chooser=el("div",null,editor), q=field(chooser,"חיפוש תושב במאגר"), results=el("div",null,chooser);
      const searchResident=async(beneficiaries=false)=>{
        if(!q.value.trim()&&!beneficiaries)throw Error("יש להזין שם או טלפון לחיפוש");
        const list=await api(beneficiaries?"beneficiary_list":"search",q.value.trim());
        if(request!==serial)return;
        results.replaceChildren();
        for(const r of list){
          const item=el("div",null,results);
          el("span",[r.full||[r.first,r.last].join(" "),r.address,r.tel].filter(Boolean).join(" · "),item);
          action(item,"הוספה לחודש",()=>{
            if(rows.some(x=>x.resident_key===r.key)&&!confirm("התושב כבר מופיע בחודש. להוסיף שורה נוספת לבדיקה?"))return;
            rows.push(fromResident(r,crypto.randomUUID()));dirty=true;results.replaceChildren();redraw();
          });
        }
        if(!list.length)el("small",beneficiaries?"לא נמצאו נתמכים משויכים":"לא נמצאו תושבים",results);
      };
      action(chooser,"חיפוש נתמך קבוע",()=>searchResident(true));
      action(chooser,"חיפוש תושב",()=>searchResident(false));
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
