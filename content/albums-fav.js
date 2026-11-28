// «Избранное» поездок — папка «_Alboms» в корне своей папки (Грегори 2026-11-28: «папки Alboms и Deleted
// переименовать в _Alboms и _Deleted… дубликаты в этих папках учитываться не будут»; так же «Папка для альбомов»
// photo-editor): в ней папка на поездку, её поездка — по метке photo-editor (.photo-editor-album.json, папку могли
// переименовать), иначе по имени «<поездка>-Albom». Читает content/albums.js, пишет tools/editor.js
export const FAV_ROOT = "_Alboms", FAV_MARK = ".photo-editor-album.json";
export const favTrip = (name) => name.trim().replace(/\s*-\s*Albom$/i, "").trim();
export async function markTrip(dir) {
  try { return JSON.parse(await (await (await dir.getFileHandle(FAV_MARK)).getFile()).text()).tripName || ""; } catch { return ""; }
}
