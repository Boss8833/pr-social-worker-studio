import getpass
import json
import os
import re
import time
from pathlib import Path
import requests

API = "https://api.pr.social/api/v1"
SESSIONS_DIR = Path("sessions")
SESSIONS_DIR.mkdir(exist_ok=True)

IG_APP_ID = "936619743392459"
SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
USER_AGENT = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
)


def shortcode_to_media_id(shortcode: str) -> str:
    media_id = 0
    for ch in shortcode:
        if ch in SHORTCODE_ALPHABET:
            media_id = media_id * 64 + SHORTCODE_ALPHABET.index(ch)
    return str(media_id)


def make_ig_session(sessionid: str, csrftoken: str = "") -> requests.Session:
    s = requests.Session()
    s.headers.update(
        {
            "User-Agent": USER_AGENT,
            "X-IG-App-ID": IG_APP_ID,
            "X-Requested-With": "XMLHttpRequest",
            "Referer": "https://www.instagram.com/",
            "Origin": "https://www.instagram.com",
        }
    )
    s.cookies.set("sessionid", sessionid, domain=".instagram.com")
    if csrftoken:
        s.cookies.set("csrftoken", csrftoken, domain=".instagram.com")
    else:
        r = s.get("https://www.instagram.com/", timeout=15)
        token = s.cookies.get("csrftoken") or ""
        if not token:
            m = re.search(r'"csrf_token":"([^"]+)"', r.text)
            token = m.group(1) if m else ""
        if token:
            s.cookies.set("csrftoken", token, domain=".instagram.com")
    csrf = s.cookies.get("csrftoken") or csrftoken or "missing"
    s.headers["X-CSRFToken"] = csrf
    return s


def login_with_password(username: str, password: str) -> tuple[str, str] | None:
    s = requests.Session()
    s.headers.update(
        {
            "User-Agent": USER_AGENT,
            "X-IG-App-ID": IG_APP_ID,
            "X-Requested-With": "XMLHttpRequest",
            "Referer": "https://www.instagram.com/accounts/login/",
            "Origin": "https://www.instagram.com",
        }
    )
    home = s.get("https://www.instagram.com/accounts/login/", timeout=15)
    csrf = s.cookies.get("csrftoken") or ""
    if not csrf:
        m = re.search(r'"csrf_token":"([^"]+)"', home.text)
        csrf = m.group(1) if m else ""
    s.headers["X-CSRFToken"] = csrf

    ts = int(time.time())
    resp = s.post(
        "https://www.instagram.com/api/v1/web/accounts/login/ajax/",
        data={
            "username": username,
            "enc_password": f"#PWD_INSTAGRAM_BROWSER:0:{ts}:{password}",
            "queryParams": "{}",
            "optIntoOneTap": "false",
        },
        timeout=20,
    )
    try:
        data = resp.json()
    except Exception:
        print("Instagram login failed: invalid response.")
        return None

    if data.get("authenticated") and s.cookies.get("sessionid"):
        return s.cookies.get("sessionid", ""), s.cookies.get("csrftoken", csrf)

    print(f"Instagram login failed: {data.get('message') or data}")
    return None


def ask_token() -> str:
    env_token = os.environ.get("PR_SOCIAL_API_TOKEN", "").strip()
    if env_token.startswith("prsa_"):
        return env_token
    while True:
        tok = input("PR.social API Key (prsa_...): ").strip()
        if tok.startswith("prsa_"):
            return tok
        print("Invalid key. It must start with prsa_")


def load_or_add_accounts() -> dict[str, requests.Session]:
    sessions: dict[str, requests.Session] = {}
    existing = sorted(SESSIONS_DIR.glob("*.json"))
    if existing:
        print(f"\nFound {len(existing)} saved account(s):")
        for f in existing:
            try:
                saved = json.loads(f.read_text(encoding="utf-8"))
                uname = str(saved.get("username") or f.stem).lstrip("@").lower()
                sid = str(saved.get("sessionid", "")).strip()
                csrf = str(saved.get("csrftoken", "")).strip()
                if len(sid) >= 20:
                    sessions[uname] = make_ig_session(sid, csrf)
                    print(f"  - @{uname} (ready)")
            except Exception as exc:
                print(f"  - {f.name} (error: {exc})")

    add_more = "y" if not sessions else input("\nAdd another Instagram account? (y/n): ").strip().lower()
    while add_more == "y":
        username = input("Instagram Username (no @): ").strip().lstrip("@")
        if not username:
            break

        pwd = getpass.getpass("Instagram Password (or press Enter to paste sessionid): ")
        creds: tuple[str, str] | None = None
        if pwd.strip():
            creds = login_with_password(username, pwd.strip())

        if not creds:
            sid = input("Paste Instagram sessionid cookie (or press Enter to skip): ").strip()
            if sid:
                if len(sid) < 20:
                    print("Invalid sessionid (too short). Not saved.")
                    sid = ""
                else:
                    creds = (sid, "")

        if creds:
            sess = make_ig_session(creds[0], creds[1])
            out_file = SESSIONS_DIR / f"{username.lower()}.json"
            out_file.write_text(
                json.dumps(
                    {
                        "username": username.lower(),
                        "sessionid": creds[0],
                        "csrftoken": sess.cookies.get("csrftoken", creds[1]),
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
            sessions[username.lower()] = sess
            print(f"Saved @{username} session!")

        add_more = input("Add another account? (y/n): ").strip().lower()

    return sessions


def link_accounts_to_pr(token: str, usernames: list[str]) -> bool:
    resp = requests.post(
        f"{API}/accounts/add",
        params={"api_token": token},
        json={"platform": "instagram", "usernames": usernames},
        timeout=20,
    ).json()

    if "error" in resp:
        print(f"Link error: {resp['error']}")
        return False

    print(
        f"\nLinked -> added: {resp.get('added', 0)} | "
        f"already_yours: {resp.get('already_yours', 0)} | "
        f"total_active: {resp.get('total_active', 0)}"
    )
    if resp.get("on_site"):
        print(f"[on_site] Already used on pr.social website (cannot use in API): {resp['on_site']}")
    if resp.get("taken"):
        print(f"[taken] Used by another API key: {resp['taken']}")
    if resp.get("confirm"):
        print(f"[confirm required]: {resp['confirm']}")
    return int(resp.get("total_active", 0)) > 0


def choose_service(token: str) -> tuple[int, int]:
    try:
        data = requests.get(f"{API}/services", params={"api_token": token}, timeout=20).json()
        services = data.get("services", [])
        if services:
            print("\nServices:")
            for s in services:
                sid = s.get("service_id") or s.get("id")
                print(
                    f"  [{sid}] {s.get('name')} ({s.get('platform')}) "
                    f"- reward: {s.get('reward')} - delay: {s.get('delay')}s"
                )
    except Exception:
        pass

    raw_id = input("\nService ID [1]: ").strip()
    service_id = int(raw_id) if raw_id.isdigit() else 1
    raw_interval = input("Loop seconds [5]: ").strip()
    interval = max(3, int(raw_interval)) if raw_interval.isdigit() else 5
    return service_id, interval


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


def main() -> None:
    print("=== PR.social Auto Bot ===")
    token = ask_token()
    sessions = load_or_add_accounts()
    if not sessions:
        print("No Instagram accounts saved.")
        return

    link_accounts_to_pr(token, list(sessions.keys()))
    service_id, poll_interval = choose_service(token)
    print(f"\nBot started! Service #{service_id}, every {poll_interval}s...\n")

    while True:
        try:
            resp = requests.post(
                f"{API}/getOrders",
                params={"api_token": token},
                json={"service_id": service_id, "count": 200},
                timeout=20,
            )
            if resp.status_code == 429:
                wait_s = int(resp.headers.get("Retry-After", 60))
                print(f"[429] Waiting {wait_s}s...")
                time.sleep(wait_s)
                continue

            batch = resp.json()
            if "error" in batch:
                err = batch["error"]
                wait_s = int(batch.get("retry_after", 60))
                print(f"[{err}] Waiting {wait_s}s...")
                if err in {"api_token_invalid", "api_key_not_active", "account_not_confirmed"}:
                    print("Stopped: check your API key or account confirmation on pr.social.")
                    break
                time.sleep(wait_s)
                continue

            orders = batch.get("orders", [])
            print(f"Fetched {len(orders)} orders...")
            done = []
            for o in orders:
                acc = str(o.get("account", "")).lstrip("@").lower()
                sess = sessions.get(acc)
                if not sess:
                    continue
                try:
                    ok = execute_instagram_action(sess, str(o.get("url", "")))
                    if ok:
                        done.append({"order_id": o["order_id"], "account": o["account"]})
                        print(f"  [OK] #{o['order_id']} -> {o['url']}")
                except Exception as exc:
                    print(f"  [FAIL] #{o['order_id']}: {exc}")

            for i in range(0, len(done), 500):
                chunk = done[i : i + 500]
                r = requests.post(
                    f"{API}/report",
                    params={"api_token": token},
                    json={"reports": chunk},
                    timeout=20,
                ).json()
                print(f"Settled: {r.get('settled', 0)}/{len(chunk)}")

            time.sleep(poll_interval)
        except KeyboardInterrupt:
            print("\nBot stopped.")
            break
        except Exception as exc:
            print(f"Network error: {exc}")
            time.sleep(10)


if __name__ == "__main__":
    main()
