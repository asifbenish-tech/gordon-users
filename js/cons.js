// המערכת השבועית + אילוצים ומשרה של איש צוות - משותף עם לוח המערכות (gordon-timetable).
//   מה שבלוח עכשיו: timetable.json -> teachers (המערכת) ו-constraints (האילוצים, נגזרים מקבצי המקור של הלוח).
//   מה שהמנהל רוצה: tcons/<uid> במאגר (הנהלה בלבד). אין מסמך = בדיוק כמו בלוח.
//   אותה רשומה בדיוק כמו cons_sync.py בלוח: off, unavail, tcons, maxdays, quota, maxq, note.
//   שינוי כאן לא מזיז שיעור לבד: הבנייה הבאה של הלוח קוראת אותו, מציגה את היקף ההשפעה, ומתפרסמת רק באישור.
import {S} from "./state.js";
import {esc} from "./util.js";
import {field} from "./ui.js";

export const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"];
const DS = ["א", "ב", "ג", "ד", "ה", "ו"];
const EDIT = ["off", "unavail", "tcons", "maxdays", "quota", "maxq", "note"];

export const consBase = name => (S.T && S.T.cons && S.T.cons[name]) || null;
export const consDoc = uid => (S.tcons && S.tcons[uid]) || null;
// האילוצים בתוקף: מה שבלוח, ועליו מה שנשמר כאן
export function consOf(p) {
  const b = consBase(p.name) || {off: [], unavail: [], tcons: {}, maxdays: null, quota: null, maxq: null, events: {}};
  const d = consDoc(p.uid), out = Object.assign({}, b);
  if (d) for (const k of EDIT) if (k in d) out[k] = d[k];
  return out;
}
// השוואה יציבה (סדר מפתחות ורשימות לא משנה)
const canon = x => Array.isArray(x) ? x.map(canon).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
  : x && typeof x === "object" ? Object.keys(x).sort().reduce((o, k) => { const v = canon(x[k]); if (v !== null && v !== "" && v !== false && !(Array.isArray(v) && !v.length) && !(typeof v === "object" && v && !Array.isArray(v) && !Object.keys(v).length)) o[k] = v; return o; }, {}) : x;
const pick = r => EDIT.reduce((o, k) => (o[k] = r ? r[k] : null, o), {});
export const sameAsBoard = (p, rec) => JSON.stringify(canon(pick(rec))) === JSON.stringify(canon(pick(Object.assign({note: ""}, consBase(p.name) || {}))));
export function consState(p) {
  if (S.tconsErr) return {cls: "bad", text: "אין עדיין גישה לאילוצים במאגר - צריך לעדכן את כללי ההרשאות (הוראות אצל קלוד)."};
  if (!consBase(p.name)) return {cls: "", text: "לא מופיע/ה בלוח המערכות (או שהלוח עוד לא פרסם אילוצים)."};
  const d = consDoc(p.uid);
  if (!d || sameAsBoard(p, d)) return {cls: "ok", text: "כמו בלוח המערכות."};
  return {cls: "warn", text: "שונה מהלוח - ייכנס בבנייה הבאה של המערכת, ורק אחרי אישור יגיע למורים."};
}

// ---- המערכת השבועית (כמו שהמורים רואים בלוח) ----
export function schedHtml(p) {
  const ev = (S.T && S.T.sched && S.T.sched[p.name]) || [];
  if (!S.T) return '<p class="hint">טוען את מערכת השעות...</p>';
  if (!ev.length) return '<p class="hint">אין שיעורים במערכת השעות המפורסמת.</p>';
  const per = {}; let maxH = 6, n = 0;
  for (const [side, d, h, lbl] of ev) {
    (per[d + "," + h] = per[d + "," + h] || []).push({side, lbl}); maxH = Math.max(maxH, h);
    if (side !== "סדירות") n++;
  }
  let rows = "";
  for (let h = 1; h <= maxH; h++) {
    rows += "<tr><th>" + h + "</th>" + DS.map((_, d) => {
      const xs = per[d + "," + h] || [];
      return "<td" + (xs.length ? ' class="' + (xs.every(x => x.side === "סדירות") ? "sed" : "on") + '"' : "") + ">" + xs.map(x => esc(x.lbl)).join("<br>") + "</td>";
    }).join("") + "</tr>";
  }
  return '<p class="hint">' + n + ' שעות בשבוע · המערכת המפורסמת בלוח</p><div class="wkwrap"><table class="wk"><thead><tr><th></th>' + DS.map(x => "<th>" + x + "</th>").join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div>";
}

// ---- טופס האילוצים והמשרה ----
const num = (name, v, attrs) => '<input name="' + name + '" type="number" inputmode="numeric" min="0" ' + (attrs || "") + ' value="' + (v == null ? "" : esc(v)) + '">';
const sel = (name, v, opts) => '<select name="' + name + '"><option value="">-</option>' + opts.map(o => '<option value="' + o + '"' + (String(v) === String(o) ? " selected" : "") + ">" + o + "</option>").join("") + "</select>";
export function consFormHtml(p) {
  const c = consOf(p), tc = c.tcons || {}, st = consState(p), side = c.side || "elem";
  const blocked = new Set([...(c.unavail || []), ...(tc.no_slots || []).map(x => x[0] + "," + x[1])]);
  const ev = c.events || {}, du = tc.day_until || {};
  const maxDays = side === "jun" ? tc.max_days : c.maxdays;
  let grid = "";
  for (let h = 1; h <= 8; h++) grid += "<tr><th>" + h + "</th>" + DS.map((_, d) => {
    const k = d + "," + h;
    if (ev[k]) return '<td class="ev" title="' + esc(ev[k]) + ' (קבוע בלוח)">' + esc(ev[k]) + "</td>";
    return '<td><label class="cb"><input type="checkbox" name="c_blk" value="' + k + '"' + (blocked.has(k) ? " checked" : "") + ' aria-label="' + DAYS[d] + " שעה " + h + '"></label></td>';
  }).join("") + "</tr>";
  const known = new Set(["max_hour", "day_until", "no_slots", "no_gaps", "max_gap", "min_per_day", "no_last", "max_days"]);
  const other = Object.keys(tc).filter(k => !known.has(k));
  return '<p class="cstate ' + st.cls + '">' + esc(st.text) + "</p>" +
    (c.desc ? '<p class="hint">' + esc(c.desc) + "</p>" : "") +
    '<div class="two">' + field("משרה (שעות שבועיות)", num("c_quota", c.quota, 'max="45"'), c.maxq && c.maxq !== c.quota ? "תקרה בפותר: " + c.maxq : "") +
    field("מקסימום ימי עבודה", num("c_maxdays", maxDays, 'max="6"')) + "</div>" +
    '<fieldset class="aud"><legend>ימי חופש</legend>' + DAYS.map(d => '<label class="pill"><input type="checkbox" name="c_off" value="' + d + '"' + ((c.off || []).includes(d) ? " checked" : "") + "><span>" + d + "</span></label>").join("") + "</fieldset>" +
    '<div class="two">' + field("לא מלמד/ת אחרי שעה (בכל יום)", sel("c_maxhour", tc.max_hour, [4, 5, 6, 7])) +
    field("מינימום שעות ביום עבודה", num("c_minday", tc.min_per_day, 'max="8"')) + "</div>" +
    '<fieldset class="aud"><legend>ביום מסוים מסיים/ת עד שעה</legend>' + DAYS.slice(0, 5).map((d, i) => '<label class="du"><span>' + d + "</span>" + sel("c_du" + i, du[i] != null ? du[i] : du[String(i)], [2, 3, 4, 5, 6, 7]) + "</label>").join("") + "</fieldset>" +
    '<div class="two"><label class="check"><input type="checkbox" name="c_nogaps"' + (tc.no_gaps ? " checked" : "") + "> בלי חלונות</label>" +
    field("חלון מקסימלי (שעות)", num("c_maxgap", tc.max_gap, 'max="4"')) + "</div>" +
    '<label class="check"><input type="checkbox" name="c_nolast"' + (tc.no_last ? " checked" : "") + "> לא בשעה האחרונה של היום</label>" +
    "<h4>שעות חסומות</h4><p class=\"hint\">לסמן שעה שאסור לשבץ בה. שעות אפורות = מפגשה / ישיבה / מגמה, קבועות בלוח.</p>" +
    '<div class="wkwrap"><table class="wk cg"><thead><tr><th></th>' + DS.map(x => "<th>" + x + "</th>").join("") + "</tr></thead><tbody>" + grid + "</tbody></table></div>" +
    (other.length ? '<p class="hint">אילוצים נוספים בלוח (נשמרים כמו שהם): ' + esc(other.join(", ")) + "</p>" : "") +
    field("הערות לבניית המערכת", '<textarea name="c_note" rows="2" maxlength="300">' + esc(consDoc(p.uid) ? consDoc(p.uid).note || "" : "") + "</textarea>") +
    (consDoc(p.uid) ? '<button type="button" class="btn ghost small" id="creset"><i class="fa-solid fa-rotate-left"></i> חזרה למה שבלוח</button>' : "");
}

// הטופס -> רשומה מלאה (או null אם האזור לא בטופס)
export function readCons(f, p) {
  if (!f.querySelector('[name="c_quota"]')) return null;
  const fd = new FormData(f), c = consOf(p), base = consBase(p.name) || {}, side = c.side || "elem";
  const n = k => { const v = String(fd.get(k) || "").trim(); return v === "" ? null : Math.max(0, parseInt(v, 10) || 0); };
  const tc = Object.assign({}, c.tcons || {});
  for (const k of ["max_hour", "day_until", "no_slots", "no_gaps", "max_gap", "min_per_day", "no_last"]) delete tc[k];
  if (n("c_maxhour")) tc.max_hour = n("c_maxhour");
  if (n("c_minday")) tc.min_per_day = n("c_minday");
  if (fd.has("c_nogaps")) tc.no_gaps = true;
  if (n("c_maxgap") != null) tc.max_gap = n("c_maxgap");
  if (fd.has("c_nolast")) tc.no_last = true;
  const du = {}; for (let i = 0; i < 5; i++) if (n("c_du" + i)) du[String(i)] = n("c_du" + i);
  if (Object.keys(du).length) tc.day_until = du;
  // שעות חסומות: מה שהיה בלוח כ"שעות חסומות" (unavail) נשאר שם; כל השאר = אילוץ אישי (no_slots)
  const blk = fd.getAll("c_blk").map(String), baseU = new Set(base.unavail || []);
  const unavail = blk.filter(k => baseU.has(k)), ns = blk.filter(k => !baseU.has(k)).map(k => k.split(",").map(Number));
  if (ns.length) tc.no_slots = ns;
  const md = n("c_maxdays");
  if (side === "jun") { delete tc.max_days; if (md) tc.max_days = md; }
  const quota = n("c_quota");
  // משרה: אם בלוח התקרה בפותר שווה למשרה (או חסרה) - מתעדכנות יחד
  const maxq = (c.maxq == null || c.maxq === c.quota) ? (c.maxq == null ? null : quota) : c.maxq;
  return {off: fd.getAll("c_off").map(String), unavail, tcons: tc, maxdays: side === "jun" ? c.maxdays : md, quota, maxq, note: String(fd.get("c_note") || "").trim()};
}
