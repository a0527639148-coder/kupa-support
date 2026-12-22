import {zipSync,strToU8} from "fflate";
export const routeLabel=t=>({D:"דיגיטלי",P:"פיזי"}[t]||"לא ידוע");
const finite=v=>v!==null&&v!==""&&Number.isFinite(Number(v));
const amount=r=>finite(r.amount)?Number(r.amount):0;
export function validId(value) {
  const s=String(value??"");
  return /^\d{9}$/.test(s)&&s!=="000000000"&&[...s].reduce((n,c,i)=>{const x=Number(c)*(i%2+1);return n+Math.floor(x/10)+x%10},0)%10===0;
}
export function fromResident(r,uid) {
  if(!r.key||!r.first||!r.last) throw Error("נדרשים מזהה תושב ושם מלא");
  const phones=String(r.phone||r.tel||"").split(";").map(x=>x.trim()).filter(Boolean);
  return {uid,resident_key:r.key,first:r.first,last:r.last,phone:phones.length===1?phones[0]:"",id:validId(r.id)?r.id:"",type:"P",amount:0};
}
export function summarize(d) {
  const rows=d.rows||[], digital=rows.filter(r=>r.type==="D"), physical=rows.filter(r=>r.type==="P");
  const sum=rs=>rs.reduce((a,r)=>a+amount(r),0);
  const cards=Object.entries(d.cards||{}).filter(([v,q])=>finite(v)&&Number(v)>0&&Number.isSafeInteger(Number(q))&&Number(q)>0).map(([v,q])=>[Number(v),Number(q)]).sort((a,b)=>a[0]-b[0]);
  const physicalCards=cards.reduce((a,[v,q])=>a+q,0),cardTotal=cards.reduce((a,[v,q])=>a+v*q,0);
  return {digital,physical,digitalTotal:sum(digital),physicalTotal:sum(physical),total:sum(digital)+sum(physical),cards,physicalCards,cardTotal,
    distributed:physical.filter(r=>r.distributed===true),done:digital.filter(r=>r.done===true)};
}
const details=r=>[r.last||"",r.first||"",r.phone||"",routeLabel(r.type),amount(r)];
export function reportRows(kind,d) {
  const s=summarize(d);
  if(kind==="digital") {
    if(!d.approved) throw Error("יש לאשר את החודש לפני יצוא טעינה");
    if(s.digital.some(r=>r.club!=="yes"||!validId(r.id)||amount(r)<=0||!r.first||!r.last)||new Set(s.digital.map(r=>r.id)).size!==s.digital.length) throw Error("יש לתקן את פרטי המועדון, הזהות והסכומים לפני יצוא");
    return [["מספר סידורי","שם משפחה","שם פרטי","תעודת זהות","סכום טעינה"],...s.digital.map((r,i)=>[i+1,r.last,r.first,r.id,amount(r)]),["מספר נתמכים",s.digital.length,"","סך טעינה",s.digitalTotal]];
  }
  if(kind==="cards") return [["ערך כרטיס","כמות","סכום"],...s.cards.map(([v,q])=>[v,q,v*q]),["סך הכול",s.physicalCards,s.cardTotal]];
  if(kind==="order") return [["מסלול","מספר מקבלים","סכום"],["דיגיטלי",s.digital.length,s.digitalTotal],["פיזי",s.physical.length,s.physicalTotal],["סך שורות",s.digital.length+s.physical.length,s.total],["כרטיסים לפי הזמנה",s.physicalCards,s.cardTotal],["פער כרטיסים לעומת שורות","",s.cardTotal-s.physicalTotal],["העברה בפועל","לא אומת",""],["היתרה הסופית","לא אומתה",""]];
  const base=[["שם משפחה","שם פרטי","טלפון","מסלול","סכום"]];
  if(kind==="done")return [base[0].concat("בוצע"),...s.digital.map(r=>details(r).concat(r.done===true?"כן":"טרם"))];
  if(kind==="physical")return [base[0].concat("חולק"),...s.physical.map(r=>details(r).concat(r.distributed===true?"כן":"טרם"))];
  if(kind==="missing")return [...base,...(d.rows||[]).filter(r=>!r.first||!r.last||!r.phone||!finite(r.amount)||amount(r)<=0||(r.type==="D"&&(!validId(r.id)||r.club!=="yes"))).map(details)];
  return [...base,...(d.rows||[]).map(details)];
}
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const col=i=>{let s="";for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
export function xlsx(rows) {
  const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml=s=>strToU8('<?xml version="1.0" encoding="UTF-8"?>'+s);
  return zipSync({
    "[Content_Types].xml":xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    "_rels/.rels":xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml":xml('<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="דוח" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels":xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml":xml('<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=col(j)+(i+1);return typeof v==="number"&&Number.isFinite(v)?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v??"")+'</t></is></c>'}).join("")+'</row>').join("")+'</sheetData></worksheet>')
  });
}
