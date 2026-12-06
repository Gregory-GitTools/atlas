// Локальный сервер (server.py, ROADMAP «Локальный сервер — один на всё»): Atlas открыт через start.bat —
// рядом есть сервер, который умеет то, чего браузер не может: открыть папку в Проводнике, файл — программой
// Windows, показать файл выделенным, прочитать папку по полному пути, положить ярлык на рабочий стол.
// Открыт с сайта или на телефоне — сервера нет, local() — false, кнопки, которым он нужен, не показываются
const HEAD = { "X-Atlas": "1" };
let asked = null;

export const local = () => (asked ??= ["localhost", "127.0.0.1"].includes(location.hostname)
  ? fetch("__local", { headers: HEAD, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => !!j?.ok).catch(() => false)
  : Promise.resolve(false));

const post = async (what, body = {}) => {
  const r = await fetch(`__${what}`, { method: "POST", headers: { ...HEAD, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error || "сервер Atlas не ответил");
  return j;
};

// ответ известен ещё до первого окна (модуль грузится при запуске — core/install.js): кнопки рисуются сразу, без прыжков
let known = false;
local().then((v) => { known = v; });
export const hasLocal = () => known;

// папка — в Проводнике, файл — своей программой
export const openOnDisk = (path) => post("open", { path });
// файл — в Проводнике, выделенным
export const showOnDisk = (path) => post("show", { path });
export const makeShortcut = () => post("shortcut");
// список папки: [{ name, dir, size, mtime }] или null — нет такой
export const listDisk = (path) => fetch(`__list?path=${encodeURIComponent(path)}`, { headers: HEAD }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const diskFile = (path) => fetch(`__file?path=${encodeURIComponent(path)}`, { headers: HEAD }).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
