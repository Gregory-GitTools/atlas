// «Избранное» поездок — папка «_Alboms» в корне своей папки (Грегори 2026-11-28: «папки Alboms и Deleted
// переименовать в _Alboms и _Deleted… дубликаты в этих папках учитываться не будут»; так же «Папка для альбомов»
// photo-editor): в ней папка на поездку, её поездка — по метке photo-editor (.photo-editor-album.json, папку могли
// переименовать), иначе по имени «<поездка>-Albom». Читает content/albums.js, пишет tools/editor.js
export const FAV_ROOT = "_Alboms", FAV_MARK = ".photo-editor-album.json";
export const favTrip = (name) => name.trim().replace(/\s*-\s*Albom$/i, "").trim();
export async function markTrip(dir) {
  try { return JSON.parse(await (await (await dir.getFileHandle(FAV_MARK)).getFile()).text()).tripName || ""; } catch { return ""; }
}
// поездка «Избранного» (trips — пути папок своей папки): папка с тем же именем, что в метке photo-editor (метка бывает и неверной — «#All_Albums»)
// или в имени без «-Albom»; нет — поездка того же дня (8 цифр в начале) с общими словами в названии
// («20250829 Juminda» → «20250829 (RMK) Juminda»; буквы без надстрочных знаков — Nömmeveski = Nommeveski), из
// равных — ближе к корню (день внутри поездки называют так же), иначе — никакая
const words = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}{3,}/gu) || [];
export function tripOf(names, trips) {
  const last = (p) => p.slice(p.lastIndexOf("/") + 1);
  for (const n of names) {
    const hit = /^\d{8}/.test(n) && [...trips].find((p) => last(p) === n);
    if (hit) return hit;
  }
  const day = names.find((n) => /^\d{8}/.test(n))?.slice(0, 8);
  if (!day) return null;
  const want = new Set(names.flatMap(words)), depth = (p) => p.split("/").length;
  const best = [...trips].filter((p) => last(p).startsWith(day)).map((p) => ({ p, n: words(last(p)).filter((w) => want.has(w)).length }))
    .filter((x) => x.n).sort((x, y) => y.n - x.n || depth(x.p) - depth(y.p));
  return best.length && !(best[1] && best[1].n === best[0].n && depth(best[1].p) === depth(best[0].p)) ? best[0].p : null;
}
