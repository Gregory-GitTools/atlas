// Цифры и график трека «Моих треков» (content/tracks.js): горные лыжи — спуски и подъёмы, отрезки по 1–10 км,
// круги, график высоты и скорости с выбором куска
import { MOVING, PAUSE, climb, clock, dec, hm, km, meters } from "./track-file.js";

const h = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });

// горные лыжи (Грегори, 2026-11-02: «подсчёт спусков и подъёмов, скорость средняя и максимальная без
// канатных дорог — специализированные трекеры так и считают»). Высота (сглаженная) поворачивает
// вверх-вниз; поворот считается, когда высота ушла от крайней точки на SKI_TURN м; подъём от низа до
// верха не меньше SKI_MIN — подъёмник, спуск — спуск. На лыжных днях Грегори (Ski Tracker): 10–33
// спуска в день, средняя на спусках 15–23 км/ч, максимальная 46–60
const SKI_TURN = 25, SKI_MIN = 40;
export function skiStats(s) {
  const prof = s.profile, n = prof.length;
  if (n < 3 || prof.some((p) => p[1] == null)) return null;
  const e = prof.map((_, i) => { const k = Math.min(2, i, n - 1 - i); let sum = 0; for (let j = i - k; j <= i + k; j++) sum += prof[j][1]; return sum / (2 * k + 1); });
  const turns = [0];
  let dir = 0, ext = 0;
  for (let i = 1; i < n; i++) {
    if (dir === 0) { if (Math.abs(e[i] - e[0]) >= SKI_TURN) { dir = e[i] > e[0] ? 1 : -1; ext = i; } continue; }
    if (dir === 1 ? e[i] > e[ext] : e[i] < e[ext]) ext = i;
    else if (Math.abs(e[ext] - e[i]) >= SKI_TURN) { turns.push(ext); dir = -dir; ext = i; }
  }
  turns.push(n - 1);
  const runs = [], lifts = [];
  for (let k = 1; k < turns.length; k++) {
    const a = turns[k - 1], b = turns[k], dh = e[b] - e[a];
    if (dh >= SKI_MIN) lifts.push([a, b]);
    else if (-dh >= SKI_MIN) runs.push([a, b]);
  }
  let dist = 0, time = 0, max = 0, vert = 0, liftUp = 0, liftTime = 0;
  // перепад — по настоящим высотам куска (сглаженная срезает вершину и низ поворота)
  const span = (a, b) => { let hi = -Infinity, lo = Infinity; for (let i = a; i <= b; i++) { hi = Math.max(hi, prof[i][1]); lo = Math.min(lo, prof[i][1]); } return hi - lo; };
  for (const [a, b] of runs) {
    vert += span(a, b);
    for (let i = a + 1; i <= b; i++) {
      const d = prof[i][0] - prof[i - 1][0], t0 = prof[i - 1][3][3], t1 = prof[i][3][3], dt = t0 && t1 ? t1 - t0 : 0;
      dist += d;
      if (dt > 0 && dt < PAUSE && d / (dt / 1000) > MOVING) time += dt;
      if (prof[i][2] > max) max = prof[i][2];
    }
  }
  for (const [a, b] of lifts) { liftUp += span(a, b); const t0 = prof[a][3][3], t1 = prof[b][3][3]; if (t0 && t1) liftTime += t1 - t0; }
  return { runs, lifts, dist, time, max, vert, liftUp, liftTime };
}
export const kmh = (m, ms) => `${dec(m / (ms / 3600000) / 1000, 1)} км/ч`;

// отрезки по 1, 2, 5, 10 км: время, скорость, набор и сброс; from и to — номера точек начала и конца
// цифры куска профиля с точки from по to — строка таблицы «По отрезкам» и «По кругам»
function partRow(prof, from, to) {
  const d = prof[to][0] - prof[from][0], t0 = prof[from][3][3], t1 = prof[to][3][3];
  const part = prof.slice(from, to + 1), [up, down] = climb(part.map((p) => p[1]));
  const es = part.map((p) => p[1]).filter((v) => v != null), vs = part.map((p) => p[2]).filter((v) => v != null);
  return { from, to, dist: d, time: t0 && t1 ? t1 - t0 : 0, up, down,
    maxV: vs.length ? Math.max(...vs) : null, minE: es.length ? Math.min(...es) : null, maxE: es.length ? Math.max(...es) : null };
}
export function splits(s, size) {
  const prof = s.profile, rows = [];
  let from = 0;
  for (let i = 1; i < prof.length; i++) {
    const last = i === prof.length - 1;
    if (prof[i][0] - prof[from][0] < size && !last) continue;
    if (prof[i][0] - prof[from][0] > 50 || !rows.length) rows.push(partRow(prof, from, i));
    from = i;
  }
  return rows;
}
// круги (Грегори 2026-11-22: «трек закольцевался — круг»): ушёл от начала круга дальше LAP_AWAY и вернулся
// ближе LAP_NEAR — круг кончается в самой близкой к началу точке этого возвращения. Остаток после последнего
// круга — не круг, в таблицу не идёт. Начало круга — начало трека; а если бег от дома до парка, там круги и домой
// (Грегори 2026-12-21: «Лаагна — не распознал круги»), — та точка по дороге, куда трек возвращался чаще всего
// (не меньше двух кругов); дорога до неё и после последнего круга — не круги. Ушёл с петли не там, где вошёл
// (Грегори: «было 3 круга с точкой пересечения в разном месте»), — после последнего круга ещё круг: от него
// по петле до точки, ближайшей к началу круга. Главное — ближайшая точка, не длина: круги бывают разные
const LAP_NEAR = 30, LAP_AWAY = 80; // м; стадион 400 м — от старта до дальнего края около 120 м
function lapEnds(prof, from) {
  const start = prof[from][3], ends = [];
  let away = false, best = -1, bestD = Infinity;
  for (let i = from + 1; i < prof.length; i++) {
    const d = meters(start, prof[i][3]);
    if (!away) { away = d > LAP_AWAY; continue; }
    if (d < LAP_NEAR) { if (d < bestD) { best = i; bestD = d; } continue; }
    if (best >= 0) { ends.push(best); best = -1; bestD = Infinity; away = d > LAP_AWAY; }
  }
  if (best >= 0) ends.push(best);
  return ends;
}
export function laps(s) {
  const prof = s.profile;
  if (prof.length < 10) return [];
  let from = 0, ends = lapEnds(prof, 0);
  // начало круга — каждая точка трека (на длинном треке — не больше 400 проб)
  const step = Math.max(1, Math.floor(prof.length / 400));
  for (let i = step; i < prof.length; i += step) {
    const e = lapEnds(prof, i);
    if (e.length >= 2 && e.length > ends.length) { from = i; ends = e; }
  }
  const rows = ends.map((to, k) => partRow(prof, k ? ends[k - 1] : from, to));
  // после последнего круга: пока трек на петле (рядом с первым кругом) — после самой дальней от начала круга точки
  // ближайшая к нему
  if (from > 0 && ends.length) {
    const loop = prof.slice(from, ends[0] + 1), start = prof[from][3], last = ends[ends.length - 1], d = [];
    for (let j = last + 1; j < prof.length && loop.some((q) => meters(q[3], prof[j][3]) < LAP_NEAR); j++) d.push(meters(start, prof[j][3]));
    const far = d.indexOf(Math.max(...d));
    if (far >= 0 && d[far] > LAP_AWAY) {
      const near = d.slice(far).reduce((k, x, i) => (x < d[far + k] ? i : k), 0) + far;
      if (near > far) rows.push(partRow(prof, last, last + 1 + near));
    }
  }
  return rows;
}
export const mmss = (ms) => {
  const sec = Math.round(ms / 1000), hh = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = String(sec % 60).padStart(2, "0");
  return hh ? `${hh}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
};

// единицы во всём отчёте трека: нажатие на цифру — следующие по кругу, у всех цифр того же рода — в цифрах, таблице
// отрезков, на графике (Грегори 2026-12-21); первые — обычные (скорость — км/ч), с них начинается каждый открытый трек.
// u — единица (подпись столбца таблицы), f — число без неё, full — цифра целиком, если пишется иначе
const UNITS = {
  dist: [{ u: "км", f: (m) => dec(m / 1000, 2), full: km }, { u: "м", f: (m) => String(Math.round(m)) }, { u: "мили", f: (m) => dec(m / 1609.344, 2) }],
  speed: [{ u: "км/ч", f: (v) => dec(v, 1) }, { u: "мин/км", f: (v) => (v > 0.5 ? mmss(3600000 / v) : "—") }, { u: "м/с", f: (v) => dec(v / 3.6, 1) }],
  dur: [{ u: "", f: mmss, full: hm }, { u: "", f: mmss }, { u: "ч", f: (ms) => dec(ms / 3600000, 2) }],
  ele: [{ u: "м", f: (e) => String(Math.round(e)) }, { u: "фут", f: (e) => String(Math.round(e / 0.3048)) }],
};
let units = {};
const unitOf = (kind) => UNITS[kind][(units[kind] || 0) % UNITS[kind].length];
export const unit = (kind) => unitOf(kind).u;
export const num = (kind, v) => unitOf(kind).f(v);
export const fmt = (kind, v) => { const x = unitOf(kind); return x.full ? x.full(v) : x.u ? `${x.f(v)} ${x.u}` : x.f(v); };
export const nextUnit = (kinds) => { for (const k of new Set(kinds)) units[k] = ((units[k] || 0) + 1) % UNITS[k].length; };
export const resetUnits = () => { units = {}; };
export const unitChanged = (kind) => !!units[kind];

// график: высота (заливка) и скорость (линия) по расстоянию; водишь — точка бежит по треку (point(точка) — показать
// её на карте, null — убрать).
// Два края (ручки) выбирают кусок трека: его цифры под графиком, на карте он ярче; «Крупнее» — график
// только по выбранному, чтобы поставить края точнее
export function chart(s, st, changed, point) {
  const W = 360, H = 120, pad = 4;
  const prof = s.profile;
  const hasEle = s.maxEle != null && s.maxEle !== s.minEle, hasSpeed = s.maxSpeed > 0;
  if (prof.length < 2 || (!hasEle && !hasSpeed)) return null;
  const box = h("div", "tk-chart");
  const last = prof.length - 1, total = prof[last][0];
  // ползунок под графиком: какая часть трека видна (Грегори, 2026-11-02: «ползунок не активен» — во весь
  // трек он занимал всю полосу и тянуть было нечего): за края — крупнее/мельче, за середину — двигать;
  // ещё колёсико мыши и два пальца над графиком
  const scroll = h("div", "tk-scroll"), thumb = h("div", "tk-thumb");
  const gripA = h("div", "tk-grip tk-grip-a"), gripB = h("div", "tk-grip tk-grip-b");
  thumb.append(gripA, gripB);
  thumb.title = "Потяните за край — график крупнее, за середину — сдвинуть";
  scroll.append(thumb);
  const placeThumb = () => {
    thumb.style.left = `${(prof[st.v0][0] / (total || 1)) * 100}%`;
    thumb.style.width = `${Math.max(2, ((prof[st.v1][0] - prof[st.v0][0]) / (total || 1)) * 100)}%`;
    scroll.classList.toggle("whole", st.v0 === 0 && st.v1 === last);
  };
  // стоянки — [первая, последняя точка]: настоящая скорость в точке медленнее MOVING, не меньше 3 точек подряд;
  // одна-две точки с дрожью GPS внутри стоянку не рвут
  const still = (i) => prof[i][4] != null && prof[i][4] < MOVING * 3.6;
  const stops = [];
  for (let i = 0; i <= last; i++) {
    if (!still(i)) continue;
    const prev = stops[stops.length - 1];
    if (prev && i - prev[1] <= 3) prev[1] = i; else stops.push([i, i]);
  }
  for (let k = stops.length - 1; k >= 0; k--) if (stops[k][1] - stops[k][0] < 2) stops.splice(k, 1);
  // куда стрелке: правой — начало стоянки левее правой ручки, левой — конец стоянки правее левой
  const stopNext = (end) => {
    if (end === "b") { for (let k = stops.length - 1; k >= 0; k--) if (stops[k][0] < st.b && stops[k][0] > st.a) return stops[k][0]; }
    else for (const [, b] of stops) if (b > st.a && b < st.b) return b;
    return null;
  };
  // номер точки по расстоянию от начала
  const idxAt = (d) => { let lo = 0, hi = last; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (prof[mid][0] < d) lo = mid; else hi = mid; } return d - prof[lo][0] < prof[hi][0] - d ? lo : hi; };
  let frame = 0;
  const zoom = (d0, d1) => {
    const w = Math.min(total, Math.max(Math.min(total, 60), d1 - d0)), a = Math.max(0, Math.min(total - w, d0));
    const v0 = idxAt(a), v1 = Math.max(v0 + 4, idxAt(a + w));
    if (v1 > last) return;
    st.v0 = v0; st.v1 = v1;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { render(); changed(false); });
  };
  const render = () => {
    const plot = h("div", "tk-plot");
    const v0 = st.v0, v1 = st.v1, D0 = prof[v0][0], D1 = prof[v1][0];
    const view = prof.slice(v0, v1 + 1);
    const eles = view.map((p) => p[1]).filter((e) => e != null), speeds = view.map((p) => p[2]).filter((v) => v != null);
    // высота и скорость — в одном масштабе для всего трека (Грегори, 2026-11-02: «при сдвиге графика он
    // деформируется» — масштаб по видимой части растягивал те же горки по-разному); подписи — по видимой
    const minE = s.minEle, maxE = s.maxEle, maxV = s.maxSpeed;
    const seenMinE = Math.min(...eles), seenMaxE = Math.max(...eles), seenMaxV = Math.max(0, ...speeds);
    const x = (d) => pad + ((d - D0) / (D1 - D0 || 1)) * (W - 2 * pad);
    const yE = (e) => H - pad - ((e - minE) / (maxE - minE || 1)) * (H - 2 * pad - 14);
    const yS = (v) => H - pad - (v / (maxV || 1)) * (H - 2 * pad - 14);
    // не больше ~400 точек на графике
    const step = Math.max(1, Math.floor(view.length / 400));
    const pts = view.filter((_, i) => i % step === 0 || i === view.length - 1);
    let html = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
    // фото на треке — фиолетовые чёрточки сверху графика
    for (const d of s.photoMarks || []) if (d >= D0 && d <= D1) html += `<rect class="tk-photo-mark" x="${(x(d) - 0.75).toFixed(1)}" y="0" width="1.5" height="9"/>`;
    // подъёмники (горные лыжи) — серой полосой под графиком
    for (const [a, b] of s.lifts || []) if (b >= v0 && a <= v1) {
      const xa = x(prof[Math.max(a, v0)][0]), xb = x(prof[Math.min(b, v1)][0]);
      html += `<rect class="tk-lift" x="${xa.toFixed(1)}" y="0" width="${Math.max(0.5, xb - xa).toFixed(1)}" height="${H}"/>`;
    }
    const e = pts.filter((p) => p[1] != null);
    if (hasEle && e.length > 1) html += `<path class="tk-ele" d="M${x(e[0][0])},${H - pad} ${e.map((p) => `L${x(p[0]).toFixed(1)},${yE(p[1]).toFixed(1)}`).join(" ")} L${x(e[e.length - 1][0])},${H - pad} Z"/>`;
    const v = pts.filter((p) => p[2] != null);
    if (hasSpeed && v.length > 1) html += `<path class="tk-speed" d="${v.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${yS(p[2]).toFixed(1)}`).join(" ")}"/>`;
    html += `<rect class="tk-out tk-out-a" y="0" height="${H}"/><rect class="tk-out tk-out-b" y="0" height="${H}"/>`;
    html += `<line class="tk-pin" x1="0" x2="0" y1="0" y2="${H}" visibility="hidden"/>`;
    html += `<line class="tk-cursor" x1="0" x2="0" y1="0" y2="${H}" visibility="hidden"/></svg>`;
    plot.innerHTML = html;
    // ручки — поверх графика, их удобно взять и пальцем
    const ha = h("div", "tk-handle"), hb = h("div", "tk-handle");
    ha.title = hb.title = "Потяните, чтобы выбрать кусок трека";
    // наибольшее и наименьшее на графике (как у Mapy.com): ▲ высшая точка, ▼ низшая, ● наибольшая скорость
    const extreme = (val, better) => view.reduce((b, p) => (val(p) != null && (b == null || better(val(p), val(b))) ? p : b), null);
    const marks = [];
    if (hasEle && eles.length) {
      marks.push([extreme((p) => p[1], (a, b) => a > b), (p) => yE(p[1]), (p) => `▲ ${fmt("ele", p[1])}`, "tk-mark-ele tk-mark-up"]);
      marks.push([extreme((p) => p[1], (a, b) => a < b), (p) => yE(p[1]), (p) => `▼ ${fmt("ele", p[1])}`, "tk-mark-ele tk-mark-down"]);
    }
    if (hasSpeed && speeds.length) marks.push([extreme((p) => p[2], (a, b) => a > b), (p) => yS(p[2]), (p) => fmt("speed", p[2]), "tk-mark-speed tk-mark-up"]);
    for (const [p, y, text, cls] of marks) {
      if (!p) continue;
      const m = h("div", `tk-mark ${cls}`, text(p));
      const left = (x(p[0]) / W) * 100;
      m.style.left = `${left}%`;
      const top = (y(p) / H) * 100;
      m.style.top = `${top}%`;
      // подпись — внутри графика: у нижнего края — над точкой, у верхнего — под ней
      if (cls.includes("tk-mark-down") && top > 80) m.classList.replace("tk-mark-down", "tk-mark-up");
      else if (cls.includes("tk-mark-up") && top < 18) m.classList.replace("tk-mark-up", "tk-mark-down");
      // у краёв графика подпись не вылезает наружу
      if (left < 12) m.classList.add("tk-mark-l"); else if (left > 88) m.classList.add("tk-mark-r");
      m.title = [fmt("dist", p[0]), clock(p[3][3])].filter(Boolean).join(" · ");
      plot.append(m);
    }
    plot.append(ha, hb);
    const legend = h("div", "tk-legend");
    if (hasEle) legend.append(h("span", "tk-leg-ele", `высота ${num("ele", seenMinE)}–${fmt("ele", seenMaxE)}`));
    if (hasSpeed) legend.append(h("span", "tk-leg-speed", `скорость до ${fmt("speed", seenMaxV)}`));
    if (v0 > 0 || v1 < prof.length - 1) legend.append(h("span", "tk-leg-zoom", `крупно: ${fmt("dist", D0)} – ${fmt("dist", D1)}`));
    const read = h("div", "tk-read", "Наведите на график — точка покажется на треке");
    box.replaceChildren(plot, scroll, legend, read);
    const svgEl = plot.querySelector("svg"), cursor = svgEl.querySelector(".tk-cursor");
    const ra = svgEl.querySelector(".tk-out-a"), rb = svgEl.querySelector(".tk-out-b");
    const place = () => {
      const a = Math.max(st.a, v0), b = Math.min(st.b, v1);
      ha.style.left = `${(x(prof[a][0]) / W) * 100}%`;
      hb.style.left = `${(x(prof[b][0]) / W) * 100}%`;
      ra.setAttribute("x", 0);
      ra.setAttribute("width", st.a <= v0 ? 0 : x(prof[a][0]));
      rb.setAttribute("x", x(prof[b][0]));
      rb.setAttribute("width", st.b >= v1 ? 0 : W - x(prof[b][0]));
    };
    place();
    // ближайшая точка к месту на графике (в пределах того, что видно)
    const at = (clientX) => {
      const r = svgEl.getBoundingClientRect();
      const d = D0 + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (D1 - D0);
      let lo = v0, hi = v1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (prof[mid][0] < d) lo = mid; else hi = mid; }
      return d - prof[lo][0] < prof[hi][0] - d ? lo : hi;
    };
    const hover = (i) => {
      const p = prof[i];
      cursor.setAttribute("x1", x(p[0])); cursor.setAttribute("x2", x(p[0])); cursor.setAttribute("visibility", "visible");
      read.textContent = [fmt("dist", p[0]), p[1] != null && fmt("ele", p[1]), (p[4] ?? p[2]) != null && fmt("speed", p[4] ?? p[2]), clock(p[3][3])].filter(Boolean).join(" · ");
      point(p[3]);
    };
    svgEl.addEventListener("pointermove", (ev) => hover(at(ev.clientX)));
    // нажатие — точка остаётся отмеченной (там можно разрезать трек)
    const pinLine = svgEl.querySelector(".tk-pin");
    const showPin = () => {
      const on = st.pin != null && st.pin >= v0 && st.pin <= v1;
      pinLine.setAttribute("visibility", on ? "visible" : "hidden");
      if (on) { pinLine.setAttribute("x1", x(prof[st.pin][0])); pinLine.setAttribute("x2", x(prof[st.pin][0])); }
    };
    showPin();
    svgEl.addEventListener("pointerdown", (ev) => { const i = at(ev.clientX); st.pin = i; showPin(); hover(i); changed(false); });
    svgEl.addEventListener("pointerleave", () => { cursor.setAttribute("visibility", "hidden"); point(st.pin != null ? prof[st.pin][3] : null); });
    // стрелка на ручке — к ближайшей стоянке: правая — влево, к началу стоянки, левая — вправо, к её концу
    // (Грегори 2026-12-21: «резать в точке с 0 скоростью»; приехал домой на машине — правой стрелкой до остановки)
    const jumps = [[ha, "a", "▶", "К концу ближайшей стоянки справа"], [hb, "b", "◀", "К началу ближайшей стоянки слева"]];
    for (const [el, end, mark, title] of jumps) {
      const btn = Object.assign(h("button", `tk-jump tk-jump-${end}`, mark), { type: "button", title });
      btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const i = stopNext(end);
        if (i == null) return;
        if (end === "a") st.a = i; else st.b = i;
        place();
        paintJumps();
        hover(i);
        changed(true);
      });
      el.append(btn);
    }
    const paintJumps = () => { for (const [el, end] of jumps) el.querySelector(".tk-jump").disabled = stopNext(end) == null; };
    for (const [el, end] of [[ha, "a"], [hb, "b"]]) {
      el.addEventListener("pointerdown", (ev) => { ev.preventDefault(); el.setPointerCapture(ev.pointerId); el.dataset.drag = "1"; });
      el.addEventListener("pointermove", (ev) => {
        if (!el.dataset.drag) return;
        const i = at(ev.clientX);
        if (end === "a") st.a = Math.min(i, st.b - 1); else st.b = Math.max(i, st.a + 1);
        place();
        hover(end === "a" ? st.a : st.b);
        changed(false);
      });
      const up = () => { if (!el.dataset.drag) return; delete el.dataset.drag; paintJumps(); changed(true); };
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    }
    box.place = () => { place(); paintJumps(); };
    paintJumps();
    placeThumb();
  };
  // колёсико — крупнее и мельче вокруг места под мышью
  box.addEventListener("wheel", (ev) => {
    const svgEl = box.querySelector("svg"), r = svgEl.getBoundingClientRect();
    if (ev.clientY > r.bottom) return;
    ev.preventDefault();
    const D0 = prof[st.v0][0], D1 = prof[st.v1][0], d = D0 + Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (D1 - D0);
    const f = Math.exp(ev.deltaY * 0.0015);
    zoom(d - (d - D0) * f, d + (D1 - d) * f);
  }, { passive: false });
  // два пальца — как на карте
  const touches = new Map();
  let pinch = null;
  box.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "touch") return;
    touches.set(ev.pointerId, ev.clientX);
    if (touches.size === 2) {
      const [x1, x2] = [...touches.values()], r = box.querySelector("svg").getBoundingClientRect();
      const D0 = prof[st.v0][0], D1 = prof[st.v1][0];
      pinch = { gap: Math.abs(x2 - x1) || 1, mid: D0 + (((x1 + x2) / 2 - r.left) / r.width) * (D1 - D0), D0, D1 };
    }
  }, true);
  box.addEventListener("pointermove", (ev) => {
    if (!touches.has(ev.pointerId)) return;
    touches.set(ev.pointerId, ev.clientX);
    if (!pinch || touches.size !== 2) return;
    const [x1, x2] = [...touches.values()], f = pinch.gap / (Math.abs(x2 - x1) || 1);
    zoom(pinch.mid - (pinch.mid - pinch.D0) * f, pinch.mid + (pinch.D1 - pinch.mid) * f);
  }, true);
  const lift = (ev) => { touches.delete(ev.pointerId); if (touches.size < 2) pinch = null; };
  box.addEventListener("pointerup", lift, true);
  box.addEventListener("pointercancel", lift, true);
  // ползунок: за край — сдвинуть этот край (крупнее/мельче), за середину — двигать, мимо — перескочить туда
  let pan = null;
  scroll.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    const r = scroll.getBoundingClientRect(), D0 = prof[st.v0][0], D1 = prof[st.v1][0], w = D1 - D0;
    const mode = ev.target === gripA ? "a" : ev.target === gripB ? "b" : thumb.contains(ev.target) ? "move" : "jump";
    let d0 = D0;
    if (mode === "jump") { d0 = ((ev.clientX - r.left) / r.width) * total - w / 2; zoom(d0, d0 + w); }
    try { scroll.setPointerCapture(ev.pointerId); } catch {}
    pan = { mode, x: ev.clientX, D0: d0, D1: d0 + w, width: r.width };
  });
  scroll.addEventListener("pointermove", (ev) => {
    if (!pan) return;
    const dd = ((ev.clientX - pan.x) / pan.width) * total;
    if (pan.mode === "a") zoom(Math.min(pan.D0 + dd, pan.D1 - 60), pan.D1);
    else if (pan.mode === "b") zoom(pan.D0, Math.max(pan.D1 + dd, pan.D0 + 60));
    else zoom(pan.D0 + dd, pan.D1 + dd);
  });
  scroll.addEventListener("pointerup", () => { pan = null; });
  scroll.addEventListener("pointercancel", () => { pan = null; });
  render();
  return box;
}

