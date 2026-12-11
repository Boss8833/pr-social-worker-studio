import base64
import getpass
import json
import os
import re
import time
import uuid
from pathlib import Path
import requests

API = "https://api.pr.social/api/v1"
SESSIONS_DIR = Path("sessions")
SESSIONS_DIR.mkdir(exist_ok=True)

IG_WEB_APP_ID = "936619743392459"
SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
WEB_UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
)
ANDROID_UA = (
    "Instagram 412.0.0.51.108 Android (34/14; 420dpi; 1080x2400; "
    "Google/google; Pixel 8; shiba; zuma; en_US; 849102341)"
)


def shortcode_to_media_id(shortcode: str) -> str:
    media_id = 0
    for ch in shortcode:
        if ch in SHORTCODE_ALPHABET:
            media_id = media_id * 64 + SHORTCODE_ALPHABET.index(ch)
    return str(media_id)


def extract_sessionid_from_auth_header(auth_header: str) -> str | None:
    if not auth_header or "IGT:2:" not in auth_header:
        return None
    try:
        b64_part = auth_header.split("IGT:2:", 1)[1].strip()
        padded = b64_part + "=" * (-len(b64_part) % 4)
        decoded = json.loads(base64.b64decode(padded).decode("utf-8"))
        sid = str(decoded.get("sessionid", "")).strip()
        return sid if len(sid) >= 20 else None
    except Exception:
        return None


def make_ig_session(sessionid: str, csrftoken: str = "") -> requests.Session:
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
    s.cookies.set("sessionid", sessionid, domain=".instagram.com")
    if csrftoken:
        s.cookies.set("csrftoken", csrftoken, domain=".instagram.com")
    else:
        try:
            r = s.get("https://www.instagram.com/", timeout=15)
            token = s.cookies.get("csrftoken") or ""
            if not token:
                m = re.search(r'"csrf_token":"([^"]+)"', r.text)
                token = m.group(1) if m else ""
            if token:
                s.cookies.set("csrftoken", token, domain=".instagram.com")
        except Exception:
            pass
    csrf = s.cookies.get("csrftoken") or csrftoken or "missing"
    s.headers["X-CSRFToken"] = csrf
    return s


def resolve_username_from_session(sess: requests.Session) -> str | None:
    try:
        r = sess.get(
            "https://www.instagram.com/api/v1/accounts/edit/web_form_data/",
            timeout=15,
        )
        if r.status_code == 200:
            uname = r.json().get("form_data", {}).get("username")
            if isinstance(uname, str) and uname.strip():
                return uname.strip().lstrip("@").lower()
    except Exception:
        pass

    try:
        r2 = sess.get("https://www.instagram.com/accounts/edit/", timeout=15)
        m = re.search(r'"username":"([A-Za-z0-9._]+)"', r2.text)
        if m:
            return m.group(1).strip().lower()
    except Exception:
        pass

    return None


def login_with_password(username: str, password: str) -> tuple[str, str, str] | None:
    clean_user = username.strip().lstrip("@").lower()
    s = requests.Session()
    guid = str(uuid.uuid4())
    phone_id = str(uuid.uuid4())
    adid = str(uuid.uuid4())
    device_id = f"android-{uuid.uuid4().hex[:16]}"

    s.headers.update(
        {
            "User-Agent": ANDROID_UA,
            "X-IG-App-ID": "567067343352427",
            "X-IG-Connection-Type": "WIFI",
            "X-IG-Capabilities": "3brTv10=",
            "Accept-Language": "en-US",
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        }
    )

    try:
        s.get("https://i.instagram.com/api/v1/si/fetch_headers/?challenge_type=signup", timeout=15)
    except Exception:
        pass

    csrf = s.cookies.get("csrftoken") or "missing"
    ts = int(time.time())
    payload = {
        "jazoest": "22452",
        "country_codes": '[{"country_code":"1","source":["default"]}]',
        "phone_id": phone_id,
        "enc_password": f"#PWD_INSTAGRAM:0:{ts}:{password}",
        "username": clean_user,
        "adid": adid,
        "guid": guid,
        "device_id": device_id,
        "google_tokens": "[]",
        "login_attempt_count": "0",
    }

    resp = s.post(
        "https://i.instagram.com/api/v1/accounts/login/",
        data={"signed_body": f"SIGNATURE.{json.dumps(payload)}"},
        timeout=20,
    )
    try:
        data = resp.json()
    except Exception:
        print(f"Instagram login failed (HTTP {resp.status_code}).")
        return None

    if data.get("two_factor_required"):
        two_info = data.get("two_factor_info", {})
        tf_identifier = two_info.get("two_factor_identifier", "")
        code = input("Enter Instagram 2FA code: ").strip()
        tf_payload = {
            "verification_code": code,
            "two_factor_identifier": tf_identifier,
            "username": clean_user,
            "device_id": device_id,
            "guid": guid,
            "verification_method": "1" if two_info.get("sms_two_factor_on") else "3",
        }
        resp = s.post(
            "https://i.instagram.com/api/v1/accounts/two_factor_login/",
            data={"signed_body": f"SIGNATURE.{json.dumps(tf_payload)}"},
            timeout=20,
        )
        try:
            data = resp.json()
        except Exception:
            print("2FA login failed.")
            return None

    sid = (
        s.cookies.get("sessionid")
        or extract_sessionid_from_auth_header(resp.headers.get("ig-set-authorization", ""))
    )
    logged_user = data.get("logged_in_user")
    if isinstance(logged_user, dict) and sid:
        real_username = str(logged_user.get("username") or clean_user).lstrip("@").lower()
        return sid, s.cookies.get("csrftoken", csrf), real_username

    err_msg = data.get("message") or data.get("error_type") or str(data)
    print(f"Instagram login failed: {err_msg}")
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
    for f in sorted(SESSIONS_DIR.glob("*.json")):
        try:
            saved = json.loads(f.read_text(encoding="utf-8"))
            uname = str(saved.get("username") or f.stem).lstrip("@").lower()
            sid = str(saved.get("sessionid", "")).strip()
            csrf = str(saved.get("csrftoken", "")).strip()
            if len(sid) >= 20 and "@" not in uname:
                sessions[uname] = make_ig_session(sid, csrf)
            else:
                f.unlink(missing_ok=True)
        except Exception:
            f.unlink(missing_ok=True)

    if sessions:
        print(f"\nFound {len(sessions)} saved account(s):")
        for uname in sessions:
            print(f"  - @{uname} (ready)")

    add_more = "y" if not sessions else input("\nAdd another account? (y/N): ").strip().lower()
    while add_more == "y":
        sid = input("Paste Instagram sessionid cookie (or press Enter to login with password): ").strip()
        creds: tuple[str, str, str] | None = None

        if sid:
            if len(sid) < 20:
                print("Invalid sessionid (too short).")
            else:
                sess = make_ig_session(sid)
                detected = resolve_username_from_session(sess)
                if detected:
                    print(f"Detected Instagram account: @{detected}")
                    creds = (sid, sess.cookies.get("csrftoken", ""), detected)
                else:
                    while True:
                        manual_u = input("Enter your Instagram username (ONLY username, no @gmail.com): ").strip().lstrip("@").lower()
                        if not manual_u:
                            break
                        if "@" in manual_u:
                            print("Please enter your Instagram @username, NOT an email address!")
                            continue
                        creds = (sid, sess.cookies.get("csrftoken", ""), manual_u)
                        break
        else:
            username = input("Instagram Username (no @): ").strip().lstrip("@")
            if not username:
                break
            pwd = getpass.getpass("Instagram Password: ")
            if pwd.strip():
                creds = login_with_password(username, pwd.strip())

        if creds:
            sid_val, csrf_val, real_uname = creds
            sess = make_ig_session(sid_val, csrf_val)
            out_file = SESSIONS_DIR / f"{real_uname}.json"
            out_file.write_text(
                json.dumps(
                    {
                        "username": real_uname,
                        "sessionid": sid_val,
                        "csrftoken": sess.cookies.get("csrftoken", csrf_val),
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
            sessions[real_uname] = sess
            print(f"Saved @{real_uname} session!")

        add_more = input("Add another account? (y/N): ").strip().lower()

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
    if resp.get("invalid"):
        print(f"[invalid] Invalid username(s): {resp['invalid']}")
    if resp.get("confirm"):
        print(f"[confirm required]: {resp['confirm']}")
    return int(resp.get("total_active", 0)) > 0


def choose_service(token: str) -> tuple[int, int, int]:
    valid_ids: dict[int, int] = {}
    try:
        data = requests.get(f"{API}/services", params={"api_token": token}, timeout=20).json()
        services = data.get("services", [])
        if services:
            print("\nServices:")
            for s in services:
                sid = int(s.get("service_id") or s.get("id"))
                dly = int(s.get("delay") or 15)
                valid_ids[sid] = dly
                print(
                    f"  [{sid}] {s.get('name')} ({s.get('platform')}) "
                    f"- reward: {s.get('reward')} - delay: {dly}s"
                )
    except Exception:
        pass

    while True:
        raw_id = input("\nService ID [1]: ").strip()
        service_id = int(raw_id) if raw_id.isdigit() else 1
        if not valid_ids or service_id in valid_ids:
            break
        print(f"Service ID #{service_id} is not available. Choose one of: {list(valid_ids.keys())}")

    raw_interval = input("Loop seconds [5]: ").strip()
    interval = max(3, int(raw_interval)) if raw_interval.isdigit() else 5
    action_delay = valid_ids.get(service_id, 15)
    return service_id, interval, action_delay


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
    service_id, poll_interval, action_delay = choose_service(token)
    last_action_by_acc: dict[str, float] = {}
    print(f"\nBot started! Service #{service_id}, poll every {poll_interval}s (action delay {action_delay}s)...\n")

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
                if err in {
                    "api_token_invalid",
                    "api_key_not_active",
                    "account_not_confirmed",
                    "platform_not_allowed",
                    "service_id_invalid",
                }:
                    print("Stopped: check your Service ID, API key, or account confirmation on pr.social.")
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
                elapsed = time.time() - last_action_by_acc.get(acc, 0.0)
                if elapsed < action_delay:
                    time.sleep(action_delay - elapsed)
                try:
                    ok = execute_instagram_action(sess, str(o.get("url", "")))
                    last_action_by_acc[acc] = time.time()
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
