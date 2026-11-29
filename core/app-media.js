// Звук в фоне в приложении Android (Грегори 2026-11-29: «APlayer фоном не играет»): свёрнутое приложение Samsung
// усыпляет, и окно сайта замолкает. Пока здесь что-то играет — музыка «Музыки» и «Плеера Atlas», свой голос,
// ролик, — оболочка (AtlasMedia, MediaService) держит строку в шторке «Пауза», и звук идёт дальше. Каждое окно
// (карта, плеер внутри неё) сообщает за себя. Играющее находится через play() — и то, чего нет на странице
// (new Audio у APlayer и своего голоса). Вне приложения — ничего не делает
const app = window.AtlasMedia;
const from = `${location.pathname}#${Math.random().toString(36).slice(2, 8)}`;
const playing = new Set(), hooked = new WeakSet();
let last = null;

function report() {
  const now = [...playing].find((m) => !m.paused && !m.ended && !m.muted); // беззвучные ролики (живые фото) — не в счёт
  const on = !!now;
  // в окне приложения нет Media Session — название песни плеер пишет в title звука
  const title = navigator.mediaSession?.metadata?.title || now?.title || "";
  const key = `${on}|${title}`;
  if (key === last) return;
  last = key;
  try { app.state(from, on, title); } catch { /* старая оболочка */ }
}

if (app) {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    playing.add(this);
    if (!hooked.has(this)) {
      hooked.add(this);
      const off = () => { if (this.paused || this.ended) playing.delete(this); report(); };
      for (const ev of ["pause", "ended", "emptied", "error"]) this.addEventListener(ev, off);
      this.addEventListener("playing", report);
      this.addEventListener("volumechange", report);
    }
    const r = play.apply(this, args);
    r?.then(report, report);
    return r;
  };
  // «Пауза» в шторке — и в окнах внутри (плеер поверх карты)
  window.atlasMediaPause = () => {
    for (const m of playing) m.pause();
    for (let i = 0; i < frames.length; i++) try { frames[i].atlasMediaPause?.(); } catch { /* чужое окно */ }
  };
  addEventListener("pagehide", () => { playing.clear(); report(); });
}
