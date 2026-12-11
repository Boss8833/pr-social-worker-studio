import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import requests

SESSIONS_DIR = Path("sessions")
SESSIONS_DIR.mkdir(exist_ok=True)

IG_WEB_APP_ID = "936619743392459"
SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
WEB_UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
)


def shortcode_to_media_id(shortcode: str) -> str:
    media_id = 0
    for ch in shortcode:
        if ch in SHORTCODE_ALPHABET:
            media_id = media_id * 64 + SHORTCODE_ALPHABET.index(ch)
    return str(media_id)


def load_sessions() -> dict[str, requests.Session]:
    sessions: dict[str, requests.Session] = {}
    for f in sorted(SESSIONS_DIR.glob("*.json")):
        try:
            saved = json.loads(f.read_text(encoding="utf-8"))
            uname = str(saved.get("username") or f.stem).lstrip("@").lower()
            sid = str(saved.get("sessionid", "")).strip()
            csrf = str(saved.get("csrftoken", "")).strip()
            if len(sid) < 20 or "@" in uname:
                continue
            s = requests.Session()
            s.headers.update(
                {
                    "User-Agent": WEB_UA,
                    "X-IG-App-ID": IG_WEB_APP_ID,
                    "X-Requested-With": "XMLHttpRequest",
                    "Referer": "https://www.instagram.com/",
                    "Origin": "https://www.instagram.com",
                }
            )
            s.cookies.set("sessionid", sid, domain=".instagram.com")
            if csrf:
                s.cookies.set("csrftoken", csrf, domain=".instagram.com")
            else:
                r = s.get("https://www.instagram.com/", timeout=15)
                token = s.cookies.get("csrftoken") or ""
                if not token:
                    m = re.search(r'"csrf_token":"([^"]+)"', r.text)
                    token = m.group(1) if m else ""
                if token:
                    s.cookies.set("csrftoken", token, domain=".instagram.com")
            s.headers["X-CSRFToken"] = s.cookies.get("csrftoken") or csrf or "missing"
            sessions[uname] = s
        except Exception:
            continue
    return sessions


def execute_instagram_action(sess: requests.Session, url: str) -> bool:
    media_match = re.search(r"instagram\.com/(?:p|reel|tv)/([A-Za-z0-9_-]+)", url)
    if media_match:
        media_id = shortcode_to_media_id(media_match.group(1))
        r = sess.post(
            f"https://www.instagram.com/api/v1/web/likes/{media_id}/like/",
            timeout=15,
        )
        return r.status_code == 200 and r.json().get("status") == "ok"

    user_match = re.search(r"instagram\.com/([^/?#]+)", url)
    if user_match:
        target = user_match.group(1).strip().lstrip("@")
        info = sess.get(
            "https://www.instagram.com/api/v1/users/web_profile_info/",
            params={"username": target},
            timeout=15,
        )
        if info.status_code != 200:
            return False
        user_id = info.json().get("data", {}).get("user", {}).get("id")
        if not user_id:
            return False
        follow = sess.post(
            f"https://www.instagram.com/api/v1/web/friendships/{user_id}/follow/",
            timeout=15,
        )
        return follow.status_code == 200 and follow.json().get("status") == "ok"

    return False


class WebhookHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        sessions = load_sessions()
        self._send_json(200, {"ok": True, "accounts": list(sessions.keys())})

    def do_POST(self) -> None:
        if self.path.split("?")[0] != "/run":
            self._send_json(404, {"error": "not_found"})
            return

        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "invalid_json"})
            return

        orders = payload.get("orders", [])
        sessions = load_sessions()
        completed = []

        for order in orders:
            order_id = order.get("order_id")
            account = str(order.get("account", "")).lstrip("@").lower()
            url = str(order.get("url", ""))
            sess = sessions.get(account)
            if not sess:
                print(f"[SKIP] Missing session for @{account}")
                continue
            try:
                if execute_instagram_action(sess, url):
                    completed.append({"order_id": order_id, "account": order.get("account")})
                    print(f"[OK] #{order_id} (@{account}) -> {url}")
            except Exception as exc:
                print(f"[ERR] #{order_id}: {exc}")

        self._send_json(200, {"completed": completed})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    sessions = load_sessions()
    print(f"Webhook Executor listening on port {port} | loaded accounts: {list(sessions.keys())}")
    ThreadingHTTPServer(("0.0.0.0", port), WebhookHandler).serve_forever()
