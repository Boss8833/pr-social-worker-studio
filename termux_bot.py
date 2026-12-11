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
        print("تعذر قراءة رد تسجيل الدخول من إنستغرام.")
        return None

    if data.get("authenticated") and s.cookies.get("sessionid"):
        return s.cookies.get("sessionid", ""), s.cookies.get("csrftoken", csrf)

    print(f"لم يكتمل الدخول بكلمة المرور: {data.get('message') or data}")
    return None


def ask_token() -> str:
    env_token = os.environ.get("PR_SOCIAL_API_TOKEN", "").strip()
    if env_token.startswith("prsa_"):
        return env_token
    while True:
        tok = input("أدخل مفتاح PR.social API (يبدأ بـ prsa_): ").strip()
        if tok.startswith("prsa_"):
            return tok
        print("المفتاح غير صحيح، يجب أن يبدأ بـ prsa_")


def load_or_add_accounts() -> dict[str, requests.Session]:
    sessions: dict[str, requests.Session] = {}
    existing = sorted(SESSIONS_DIR.glob("*.json"))
    if existing:
        print(f"\nتم العثور على {len(existing)} جلسة محفوظة:")
        for f in existing:
            try:
                saved = json.loads(f.read_text(encoding="utf-8"))
                uname = str(saved.get("username") or f.stem).lstrip("@").lower()
                sid = str(saved.get("sessionid", "")).strip()
                csrf = str(saved.get("csrftoken", "")).strip()
                if sid:
                    sessions[uname] = make_ig_session(sid, csrf)
                    print(f"  - @{uname} (جاهز)")
            except Exception as exc:
                print(f"  - {f.name} (خطأ: {exc})")

    add_more = "y" if not sessions else input("\nهل تريد إضافة حساب إنستغرام آخر؟ (y/n): ").strip().lower()
    while add_more == "y":
        username = input("اسم مستخدم إنستغرام (بدون @): ").strip().lstrip("@")
        if not username:
            break

        mode = input("اختر طريقة الربط: [1] لصق sessionid (الأضمن)  [2] اسم المستخدم وكلمة المرور [1]: ").strip()
        creds: tuple[str, str] | None = None
        if mode == "2":
            pwd = getpass.getpass("كلمة مرور إنستغرام: ")
            creds = login_with_password(username, pwd)

        if not creds:
            sid = input("الصق قيمة cookie الـ sessionid لحسابك: ").strip()
            if sid:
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
            print(f"تم حفظ جلسة @{username} في {out_file}.")

        add_more = input("إضافة حساب آخر؟ (y/n): ").strip().lower()

    return sessions


def link_accounts_to_pr(token: str, usernames: list[str]) -> bool:
    resp = requests.post(
        f"{API}/accounts/add",
        params={"api_token": token},
        json={"platform": "instagram", "usernames": usernames},
        timeout=20,
    ).json()

    if "error" in resp:
        print(f"خطأ عند ربط الحسابات: {resp['error']}")
        return False

    print(
        f"\nنتيجة الربط -> مضاف: {resp.get('added', 0)} | "
        f"مرتبط مسبقًا: {resp.get('already_yours', 0)} | "
        f"نشط حاليًا: {resp.get('total_active', 0)}"
    )
    if resp.get("on_site"):
        print(f"تنبيه (on_site): الحسابات {resp['on_site']} مسجلة على الموقع الرئيسي ولا تقبل API.")
    if resp.get("taken"):
        print(f"تنبيه (taken): الحسابات {resp['taken']} مرتبطة بمفتاح آخر.")
    if resp.get("confirm"):
        print(f"تأكيد مطلوب: {resp['confirm']}")
    return int(resp.get("total_active", 0)) > 0


def choose_service(token: str) -> tuple[int, int]:
    try:
        data = requests.get(f"{API}/services", params={"api_token": token}, timeout=20).json()
        services = data.get("services", [])
        if services:
            print("\nالخدمات المتاحة:")
            for s in services:
                sid = s.get("service_id") or s.get("id")
                print(
                    f"  [{sid}] {s.get('name')} ({s.get('platform')}) "
                    f"- السعر: {s.get('reward')} - الفاصل: {s.get('delay')}ث"
                )
    except Exception:
        pass

    raw_id = input("\nأدخل رقم الخدمة المطلوبة [الافتراضي 1]: ").strip()
    service_id = int(raw_id) if raw_id.isdigit() else 1
    raw_interval = input("الفاصل بين الدورات بالثواني [الافتراضي 5]: ").strip()
    interval = max(3, int(raw_interval)) if raw_interval.isdigit() else 5
    return service_id, interval


def execute_instagram_action(sess: requests.Session, url: str) -> bool:
    # 1) Like post/reel
    media_match = re.search(r"instagram\.com/(?:p|reel|tv)/([A-Za-z0-9_-]+)", url)
    if media_match:
        media_id = shortcode_to_media_id(media_match.group(1))
        r = sess.post(
            f"https://www.instagram.com/api/v1/web/likes/{media_id}/like/",
            timeout=15,
        )
        return r.status_code == 200 and r.json().get("status") == "ok"

    # 2) Follow user profile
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
    print("=== PR.social Termux Auto Bot (Zero-Dependency Mode) ===")
    token = ask_token()
    sessions = load_or_add_accounts()
    if not sessions:
        print("لا توجد جلسات إنستغرام. أعد التشغيل وأضف حسابًا واحدًا على الأقل.")
        return

    link_accounts_to_pr(token, list(sessions.keys()))
    service_id, poll_interval = choose_service(token)
    print(f"\nبدأ البوت للخدمة #{service_id} كل {poll_interval} ثوانٍ...\n")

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
                print(f"[429] انتظار {wait_s} ثانية...")
                time.sleep(wait_s)
                continue

            batch = resp.json()
            if "error" in batch:
                err = batch["error"]
                wait_s = int(batch.get("retry_after", 60))
                print(f"[{err}] انتظار {wait_s} ثانية...")
                if err in {"api_token_invalid", "api_key_not_active", "account_not_confirmed"}:
                    print("توقف البوت: تحقق من حالة المفتاح أو تأكيد الحسابات في PR.social.")
                    break
                time.sleep(wait_s)
                continue

            orders = batch.get("orders", [])
            print(f"تم جلب {len(orders)} طلب...")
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
                print(f"تمت التسوية: {r.get('settled', 0)}/{len(chunk)}")

            time.sleep(poll_interval)
        except KeyboardInterrupt:
            print("\nتم إيقاف البوت.")
            break
        except Exception as exc:
            print(f"خطأ اتصال: {exc}")
            time.sleep(10)


if __name__ == "__main__":
    main()
