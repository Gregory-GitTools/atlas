"""Локальный сервер Atlas (ROADMAP, раздел 0: «Локальный сервер — один на всё»). Запускает его start.bat.

Как `python -m http.server 8644`, плюс то, чего браузер сам не умеет (File System Access API не говорит
странице, где папка лежит на диске, и не открывает Проводник):
  GET  /__local            — сервер есть: {"ok": true, "version": 1}
  GET  /__list?path=E:\\…   — список папки: [{name, dir, size, mtime}]
  GET  /__file?path=E:\\…   — файл с диска
  POST /__open {path}       — папку — в Проводнике (окно — на передний план), файл — программой Windows
  POST /__show {path}       — файл в Проводнике, выделенным
  POST /__shortcut          — ярлык «Atlas» на рабочий стол (запускает start.bat)

Только с этого компьютера (127.0.0.1) и только для самой страницы Atlas: у запросов /__… должен быть
заголовок X-Atlas (чужая страница поставить его не может без разрешения, а разрешений сервер не даёт),
у POST — ещё и свой Origin. Пути — только абсолютные пути Windows («E:\\…»), без сетевых.
ATLAS_DRY=1 — проверка (tools/test.mjs): /__open, /__show и /__shortcut ничего не запускают.
"""

import ctypes
import http.server
import json
import os
import re
import subprocess
import sys
import threading
import time
from urllib.parse import parse_qs, urlparse

sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")

PORT = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8644
DRY = os.environ.get("ATLAS_DRY") == "1"
ROOT = os.path.dirname(os.path.abspath(__file__))
ORIGINS = {f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"}
ABS = re.compile(r"^[a-zA-Z]:[\\/]")
WIN = sys.platform == "win32"


def good_path(p):
    return isinstance(p, str) and ABS.match(p) and ".." not in re.split(r"[\\/]", p)


def bring_explorer(name):
    # окно Проводника с этой папкой — на передний план (как в photo-editor/server.py: Windows не даёт фоновому
    # процессу забирать фокус — Alt, «поверх всех» на миг и SwitchToThisWindow)
    if not WIN:
        return
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    found = []

    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd):
            cls = ctypes.create_unicode_buffer(256)
            user32.GetClassNameW(hwnd, cls, 256)
            if cls.value == "CabinetWClass":
                buf = ctypes.create_unicode_buffer(512)
                user32.GetWindowTextW(hwnd, buf, 512)
                if buf.value.rsplit(" — ", 1)[0].rstrip().rsplit("\\", 1)[-1] == name:
                    found.append(hwnd)
        return True

    deadline = time.time() + 3
    while time.time() < deadline and not found:
        time.sleep(0.1)
        user32.EnumWindows(proc(cb), 0)
    if not found:
        return
    hwnd = found[0]
    user32.ShowWindow(hwnd, 9)
    user32.keybd_event(0x12, 0, 0, 0)
    user32.keybd_event(0x12, 0, 2, 0)
    user32.SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x43)
    user32.SetForegroundWindow(hwnd)
    user32.SetWindowPos(hwnd, -2, 0, 0, 0, 0, 0x43)
    user32.SwitchToThisWindow(hwnd, True)


def open_path(path):
    if os.path.isdir(path):
        ctypes.windll.user32.AllowSetForegroundWindow(-1)
        subprocess.Popen(["explorer", path])  # без shell — без подстановки команд
        bring_explorer(os.path.basename(path.rstrip("\\/")) or path)
    else:
        os.startfile(path)  # программой, которую Windows выбрала для этого вида файлов


def show_path(path):
    subprocess.Popen(f'explorer /select,"{path}"')
    bring_explorer(os.path.basename(os.path.dirname(path)))


def make_shortcut():
    desk = os.path.join(os.environ.get("USERPROFILE", ""), "Desktop")
    script = (
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATLAS_LNK);"
        "$s.TargetPath=$env:ATLAS_BAT;$s.WorkingDirectory=$env:ATLAS_DIR;$s.IconLocation=$env:ATLAS_ICO;"
        "$s.WindowStyle=7;$s.Description='Atlas';$s.Save()"
    )
    env = dict(os.environ, ATLAS_LNK=os.path.join(desk, "Atlas.lnk"), ATLAS_BAT=os.path.join(ROOT, "start.bat"),
               ATLAS_DIR=ROOT, ATLAS_ICO=os.path.join(ROOT, "icons", "te.ico"))
    subprocess.run(["powershell", "-NoProfile", "-Command", script], env=env, check=True, timeout=20,
                   creationflags=0x08000000)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        # код программы — всегда свежий (как «no-cache» в sw.js)
        if not self.path.startswith("/__"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def mine(self):
        if self.client_address[0] not in ("127.0.0.1", "::1") or self.headers.get("X-Atlas") != "1":
            self.send_error(403)
            return False
        origin = self.headers.get("Origin")
        if self.command == "POST" and origin not in ORIGINS:
            self.send_error(403)
            return False
        return True

    def reply(self, data, code=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if not url.path.startswith("/__"):
            return super().do_GET()
        if not self.mine():
            return
        path = parse_qs(url.query).get("path", [""])[0]
        if url.path == "/__local":
            return self.reply({"ok": True, "version": 1})
        if url.path == "/__list":
            if not good_path(path) or not os.path.isdir(path):
                return self.reply({"error": "нет такой папки"}, 404)
            out = []
            with os.scandir(path) as it:
                for e in it:
                    try:
                        st = e.stat()
                        out.append({"name": e.name, "dir": e.is_dir(), "size": 0 if e.is_dir() else st.st_size, "mtime": int(st.st_mtime * 1000)})
                    except OSError:
                        pass
            return self.reply(sorted(out, key=lambda x: (not x["dir"], x["name"].lower())))
        if url.path == "/__file":
            if not good_path(path) or not os.path.isfile(path):
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Length", str(os.path.getsize(path)))
            self.end_headers()
            with open(path, "rb") as f:
                self.copyfile(f, self.wfile)
            return
        self.send_error(404)

    def do_POST(self):
        if not self.path.startswith("/__"):
            return self.send_error(404)
        if not self.mine():
            return
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except ValueError:
            return self.send_error(400)
        path = data.get("path", "")
        if self.path in ("/__open", "/__show"):
            if not good_path(path) or not os.path.exists(path):
                return self.reply({"error": "нет такого места на диске"}, 404)
            if not DRY:
                threading.Thread(target=open_path if self.path == "/__open" else show_path, args=(path,), daemon=True).start()
            return self.reply({"ok": True})
        if self.path == "/__shortcut":
            if not DRY:
                try:
                    make_shortcut()
                except Exception as e:  # noqa: BLE001 — сказать странице, что не вышло
                    return self.reply({"error": str(e)}, 500)
            return self.reply({"ok": True})
        self.send_error(404)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    # слушает все адреса, как прежний http.server (страницу можно открыть с телефона в той же сети), но /__… —
    # только с этого компьютера (mine)
    with http.server.ThreadingHTTPServer(("", PORT), Handler) as httpd:
        print(f"Atlas: http://localhost:{PORT}/", flush=True)
        httpd.serve_forever()
