import getpass
import os
import re
import time
from pathlib import Path
import requests
from instagrapi import Client

API = "https://api.pr.social/api/v1"
SESSIONS_DIR = Path("sessions")
SESSIONS_DIR.mkdir(exist_ok=True)


def ask_token() -> str:
    env_token = os.environ.get("PR_SOCIAL_API_TOKEN", "").strip()
    if env_token.startswith("prsa_"):
        return env_token
    while True:
        tok = input("أدخل مفتاح PR.social API (يبدأ بـ prsa_): ").strip()
        if tok.startswith("prsa_"):
            return tok
        print("المفتاح غير صحيح، يجب أن يبدأ بـ prsa_")


def login_instagram_accounts() -> dict[str, Client]:
    clients: dict[str, Client] = {}
    existing = sorted(SESSIONS_DIR.glob("*.json"))
    if existing:
        print(f"\nتم العثور على {len(existing)} جلسة محفوظة:")
        for f in existing:
            uname = f.stem
            cl = Client()
            try:
                cl.load_settings(str(f))
                clients[uname.lower()] = cl
                print(f"  - @{uname} (جاهز)")
            except Exception as exc:
                print(f"  - @{uname} (فشل تحميل الجلسة: {exc})")

    add_more = "y" if not clients else input("\nهل تريد تسجيل حساب إنستغرام جديد؟ (y/n): ").strip().lower()
    while add_more == "y":
        username = input("اسم مستخدم إنستغرام (بدون @): ").strip().lstrip("@")
        if not username:
            break
        password = getpass.getpass("كلمة مرور إنستغرام: ")
        cl = Client()
        try:
            cl.login(username, password)
            session_path = SESSIONS_DIR / f"{username}.json"
            cl.dump_settings(str(session_path))
            clients[username.lower()] = cl
            print(f"تم تسجيل وحفظ جلسة @{username} بنجاح.")
        except Exception as exc:
            print(f"فشل تسجيل الدخول لـ @{username}: {exc}")
        add_more = input("إضافة حساب آخر؟ (y/n): ").strip().lower()

    return clients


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
        print(f"تنبيه (on_site): الحسابات {resp['on_site']} مستخدمة في الموقع الرئيسي ولا تعمل عبر API.")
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


def execute_action(cl: Client, url: str) -> bool:
    if "/p/" in url or "/reel/" in url or "/tv/" in url:
        media_pk = cl.media_pk_from_url(url)
        return bool(cl.media_like(media_pk))
    match = re.search(r"instagram\.com/([^/?#]+)", url)
    if match:
        target_user = match.group(1)
        user_id = cl.user_id_from_username(target_user)
        return bool(cl.user_follow(user_id))
    return False


def main() -> None:
    print("=== PR.social Termux Auto Bot ===")
    token = ask_token()
    clients = login_instagram_accounts()
    if not clients:
        print("لا توجد حسابات إنستغرام مسجلة. أعد التشغيل وسجّل حسابًا واحدًا على الأقل.")
        return

    link_accounts_to_pr(token, list(clients.keys()))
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
                cl = clients.get(acc)
                if not cl:
                    continue
                try:
                    ok = execute_action(cl, str(o.get("url", "")))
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
