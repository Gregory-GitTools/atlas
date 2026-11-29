// Пути выбранных файлов внутри выбранной папки («Папка/Альбом/01.mp3»): в браузере — webkitRelativePath, в
// приложении Android у файлов его нет — оболочка кладёт пути в window.atlasPickedPaths, в том же порядке, перед
// тем как отдать файлы (MainActivity, выбор папки). Плеер внутри карты (iframe) берёт их у окна карты
export function pickedPaths(files) {
  let app = null;
  try { app = window.atlasPickedPaths || window.parent.atlasPickedPaths; } catch { /* чужое окно */ }
  const use = Array.isArray(app) && app.length === files.length && files.every((f, i) => !f.webkitRelativePath && app[i].endsWith(`/${f.name}`));
  return files.map((f, i) => f.webkitRelativePath || (use ? app[i] : f.name));
}

// открыть выбор папки (<input webkitdirectory>): приложению сказать заранее — сам WebView папку от файлов не отличает
export function pickFolder(input) {
  try { (window.AtlasApp || window.parent.AtlasApp)?.pickFolder?.(); } catch { /* старая оболочка */ }
  input.click();
}
