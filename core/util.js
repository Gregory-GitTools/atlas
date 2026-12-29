// Общие мелочи для модулей и ядра.
// Наименьшее и наибольшее — циклом: Math.min(...a) на треке в несколько дней (больше ~120 тыс. точек) падает
// («Maximum call stack size exceeded»); у пустого — Infinity / -Infinity, как у Math.min() / Math.max()
export function lo(a) { let m = Infinity; for (const v of a) if (v < m) m = v; return m; }
export function hi(a) { let m = -Infinity; for (const v of a) if (v > m) m = v; return m; }
// рамка точек [lng, lat] для fitBounds
export function boundsOf(pts) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of pts) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return [[w, s], [e, n]];
}
