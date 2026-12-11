export interface EndpointSpec {
  method: "GET" | "POST";
  path: string;
  params: string;
  description: string;
  mode: "الحسابات والخدمات" | "الوضع الدفعي" | "الوضع الفردي" | "عام";
}

export interface ErrorCodeSpec {
  code: string;
  category: "ليس خطأ" | "أصلح في البوت" | "من جهتنا";
  meaning: string;
}

export const WORKFLOW_STEPS = [
  {
    step: 1,
    title: "احصل على مفتاح API",
    detail:
      "أنشئ مفتاحك من قسم المطورين في PR.social (يبدأ بـ prsa_). احفظه كما تحفظ كلمة المرور وأدخله هنا في جلسة الخادم الآمنة.",
  },
  {
    step: 2,
    title: "ربط الحسابات",
    detail:
      "استخدم POST /accounts/add لربط حتى 1,000 حساب في الاستدعاء الواحد (يدعم name أو @name أو رابط الملف الشخصي). تُسند الطلبات فقط للحسابات المرتبطة بمفتاحك.",
  },
  {
    step: 3,
    title: "جلب الطلبات",
    detail:
      "يأخذ POST /getOrders حتى 200 طلب في الاستدعاء الواحد: يطابق الخادم حساباتك المتاحة مع الطلبات المفتوحة. لديك 10 دقائق لتنفيذ كل مهمة مسندة.",
  },
  {
    step: 4,
    title: "نفّذ وأرسل النتائج",
    detail:
      "نفّذ الإجراءات المطلوبة، ثم أرسل POST /report مع ما يصل إلى 500 نتيجة في استدعاء واحد. تُدفع مكافأة كل مهمة مؤكدة فورًا إلى رصيدك.",
  },
];

export const API_ENDPOINTS: EndpointSpec[] = [
  {
    method: "POST",
    path: "/accounts/add",
    params: "platform, usernames[]",
    description: "اربط حتى 1,000 حساب بمفتاحك",
    mode: "الحسابات والخدمات",
  },
  {
    method: "GET",
    path: "/accounts",
    params: "platform, status, page, limit",
    description: "قائمة حساباتك مع حالة التحقق والأرقام",
    mode: "الحسابات والخدمات",
  },
  {
    method: "POST",
    path: "/accounts/unlink",
    params: "platform, usernames[]",
    description: "إلغاء ربط الحسابات: تتوقف عن استلام الطلبات فورًا",
    mode: "الحسابات والخدمات",
  },
  {
    method: "GET",
    path: "/services",
    params: "api_token",
    description: "كل الخدمات المفتوحة مع سعر كل منها والفاصل الزمني وحجم العمل المنتظر",
    mode: "الحسابات والخدمات",
  },
  {
    method: "POST",
    path: "/getOrders",
    params: "service_id, count",
    description: "دفعة واحدة: استلام حتى 200 طلب لحساباتك المرتبطة المتاحة في استدعاء واحد",
    mode: "الوضع الدفعي",
  },
  {
    method: "POST",
    path: "/report",
    params: "reports[{order_id, account}]",
    description: "دفعة واحدة: تسوية حتى 500 طلب مكتمل في استدعاء واحد مع نتيجة لكل منها",
    mode: "الوضع الدفعي",
  },
  {
    method: "GET",
    path: "/getOrder",
    params: "service_id, account_identity",
    description: "الوضع الفردي: طلب واحد لحساب واحد",
    mode: "الوضع الفردي",
  },
  {
    method: "GET",
    path: "/check",
    params: "order_id, account_identity",
    description: "الوضع الفردي: أكّد طلبًا واحدًا، ويُدفع المبلغ مباشرة",
    mode: "الوضع الفردي",
  },
  {
    method: "GET",
    path: "/ignore",
    params: "order_id, account_identity",
    description: "أعِد المهمة إلى قائمة المهام المتاحة (لا يُعرض هذا الطلب على الحساب لنحو 24 ساعة)",
    mode: "الوضع الفردي",
  },
  {
    method: "GET",
    path: "/cancel",
    params: "order_id, account_identity",
    description: "لرابط متعطّل: بعد عدة إلغاءات يُفحص الرابط ويُسحب الطلب المتعطّل",
    mode: "الوضع الفردي",
  },
  {
    method: "GET",
    path: "/health",
    params: "بدون مفتاح",
    description: "التحقق من أن خدمة PR.social API تعمل حاليًا",
    mode: "عام",
  },
];

export const ERROR_CODES: ErrorCodeSpec[] = [
  { code: "empty", category: "ليس خطأ", meaning: "لم يكن هناك طلب في تلك اللحظة: انتظر retry_after (عادة 60 ث)" },
  { code: "flood", category: "ليس خطأ", meaning: "طلبات متكررة جدًا أو تجاوز للحد: انتظر retry_after" },
  { code: "account_check_pending", category: "ليس خطأ", meaning: "لم تنتهِ مراجعة الحساب بعد" },
  { code: "completion_not_registered", category: "ليس خطأ", meaning: "أُغلق الطلب قبل وصول التقرير" },
  { code: "order_not_taken", category: "أصلح في البوت", meaning: "لم يعد الطلب مخصّصًا لهذا الحساب" },
  { code: "account_not_linked", category: "أصلح في البوت", meaning: "الحساب غير مرتبط بهذا المفتاح" },
  { code: "account_not_confirmed", category: "أصلح في البوت", meaning: "الحساب غير مؤكد بعد (أو لا توجد حسابات مؤكدة مرتبطة لهذه المنصة)" },
  { code: "account_check_failed", category: "أصلح في البوت", meaning: "لم يجتز الحساب المراجعة" },
  { code: "service_id_invalid", category: "أصلح في البوت", meaning: "service_id غير معروف أو غير نشط" },
  { code: "account_identity_invalid", category: "أصلح في البوت", meaning: "لم يُرسل account_identity أو لا يمكن قراءته" },
  { code: "api_token_invalid", category: "أصلح في البوت", meaning: "المفتاح غير صحيح، أو متوقف، أو تم استبداله" },
  { code: "api_key_not_active", category: "أصلح في البوت", meaning: "مفتاح API غير مفعّل حاليًا" },
  { code: "platform_invalid", category: "أصلح في البوت", meaning: "شبكة غير معروفة في طلب الحسابات" },
  { code: "usernames_required", category: "أصلح في البوت", meaning: "استدعاء /accounts/add دون أسماء مستخدمين" },
  { code: "reports_required", category: "أصلح في البوت", meaning: "استدعاء /report بدون تقارير" },
  { code: "too_many_accounts", category: "أصلح في البوت", meaning: "يوجد أكثر من 1,000 اسم مستخدم في استدعاء واحد" },
  { code: "too_many_reports", category: "أصلح في البوت", meaning: "يوجد أكثر من 500 عنصر في استدعاء /report واحد" },
  { code: "invalid_item", category: "أصلح في البوت", meaning: "عنصر تقرير بدون order_id أو حساب" },
  { code: "service_unavailable", category: "من جهتنا", meaning: "تعذّر الوصول إلى API مؤقتًا: أعد المحاولة" },
  { code: "server_error", category: "من جهتنا", meaning: "خطأ من جهة الخادم: أعد المحاولة لاحقًا" },
  { code: "busy", category: "من جهتنا", meaning: "قاعدة البيانات كانت مشغولة: أعد المحاولة" },
];

export const ANTI_BAN_RULES = [
  {
    title: "مهلة المهمة (10 دقائق)",
    detail: "لديك 10 دقائق لتقديم تقرير عن الطلب المسند، وبعدها يعود تلقائيًا إلى قائمة الطلبات المتاحة. مهمة واحدة في كل مرة لكل حساب.",
  },
  {
    title: "وتيرة الطلبات (empty / flood)",
    detail: "يعني الرد empty أنه لا توجد طلبات لهذه الخدمة حاليًا: انتظر retry_after ثانية قبل إرسال طلب آخر وإلا فسيكون الرد flood.",
  },
  {
    title: "الفاصل الزمني (delay)",
    detail: "يحدد الحقل delay في /services الفاصل بالثواني بين إجرائين متتاليين لنفس الحساب لحمايته من الحظر.",
  },
  {
    title: "أولوية الطابور",
    detail: "تُسلّم الطلبات بحسب الترتيب في الطابور مهما كان سعرها، ويُدفع عن كل إجراء مؤكد بحسب سعر طلبه فورًا.",
  },
];

export function buildPythonBotCode(serviceId: number, platform: string, count: number): string {
  return `import os
import time
import requests

API = "https://api.pr.social/api/v1"
TOKEN = os.environ.get("PR_SOCIAL_API_TOKEN", "prsa_your_token_here")
SERVICE_ID = ${serviceId}
PLATFORM = "${platform}"
BATCH_COUNT = ${Math.min(200, Math.max(1, count))}

# 1. ربط أسماء الحسابات (مرة واحدة أو عند إضافة حسابات جديدة - حتى 1000 حساب)
def link_accounts(usernames: list[str]) -> dict:
    resp = requests.post(
        f"{API}/accounts/add",
        params={"api_token": TOKEN},
        json={"platform": PLATFORM, "usernames": usernames},
        timeout=20,
    )
    return resp.json()

def execute_social_action(account: str, target_url: str) -> bool:
    """
    نفّذ الإجراء الفعلي هنا (متابعة / إعجاب / انضمام) عبر عميل المنصة الخاص بك.
    أرجِع True فقط عند نجاح التنفيذ قبل انتهاء مهلة الـ 10 دقائق.
    """
    # TODO: Integrate your platform client action here
    print(f"[ACTION] account={account} -> {target_url}")
    return True

def run_worker():
    print(f"Starting PR.social Worker for service #{SERVICE_ID}...")
    while True:
        try:
            resp = requests.post(
                f"{API}/getOrders",
                params={"api_token": TOKEN},
                json={"service_id": SERVICE_ID, "count": BATCH_COUNT},
                timeout=20,
            )
            if resp.status_code == 429:
                wait_s = int(resp.headers.get("Retry-After", 60))
                time.sleep(wait_s)
                continue

            batch = resp.json()
            if "error" in batch:
                wait_s = int(batch.get("retry_after", 60))
                print(f"[{batch['error']}] waiting {wait_s}s...")
                time.sleep(wait_s)
                continue

            orders = batch.get("orders", [])
            done = []
            for o in orders:
                if execute_social_action(o["account"], o["url"]):
                    done.append({"order_id": o["order_id"], "account": o["account"]})

            # إرسال التقارير على دفعات بحد أقصى 500 لكل استدعاء
            for i in range(0, len(done), 500):
                chunk = done[i : i + 500]
                r = requests.post(
                    f"{API}/report",
                    params={"api_token": TOKEN},
                    json={"reports": chunk},
                    timeout=20,
                ).json()
                print(f"Settled {r.get('settled', 0)}/{len(chunk)}")

        except Exception as exc:
            print(f"Worker error: {exc}")
            time.sleep(15)

if __name__ == "__main__":
    # مثال: link_accounts(["acc_one", "@acc_two"])
    run_worker()
`;
}

export function buildNodeBotCode(serviceId: number, platform: string, count: number): string {
  return `const API = "https://api.pr.social/api/v1";
const TOKEN = process.env.PR_SOCIAL_API_TOKEN ?? "prsa_your_token_here";
const SERVICE_ID = ${serviceId};
const PLATFORM = "${platform}";
const BATCH_COUNT = ${Math.min(200, Math.max(1, count))};

const post = async (path, body) => {
  const res = await fetch(\`\${API}\${path}?api_token=\${encodeURIComponent(TOKEN)}\`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, retryAfter: res.headers.get("retry-after"), data: await res.json() };
};

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function executeSocialAction(account, targetUrl) {
  // TODO: نفّذ الإجراء الفعلي على الحساب ثم أرجِع true عند نجاحه
  console.log(\`[ACTION] account=\${account} -> \${targetUrl}\`);
  return true;
}

async function runWorker() {
  // ربط الحسابات عند الحاجة (حتى 1000 اسم مستخدم)
  // await post("/accounts/add", { platform: PLATFORM, usernames: ["acc_one", "@acc_two"] });

  while (true) {
    try {
      const { status, retryAfter, data: batch } = await post("/getOrders", {
        service_id: SERVICE_ID,
        count: BATCH_COUNT,
      });

      if (status === 429) {
        await sleep(Number(retryAfter ?? 60));
        continue;
      }

      if (batch.error) {
        const waitSec = Number(batch.retry_after ?? 60);
        console.log(\`[\${batch.error}] waiting \${waitSec}s...\`);
        await sleep(waitSec);
        continue;
      }

      const done = [];
      for (const order of batch.orders ?? []) {
        if (await executeSocialAction(order.account, order.url)) {
          done.push({ order_id: order.order_id, account: order.account });
        }
      }

      for (let i = 0; i < done.length; i += 500) {
        const chunk = done.slice(i, i + 500);
        const { data: report } = await post("/report", { reports: chunk });
        console.log(\`Settled \${report.settled ?? 0}/\${chunk.length}\`);
      }
    } catch (err) {
      console.error("Worker error:", err);
      await sleep(15);
    }
  }
}

runWorker();
`;
}

export function buildWebhookExecutorCode(): string {
  return `"""
منفّذ Webhook خارجي بدون مكتبات ثقيلة للربط مع PR.social Worker Studio
----------------------------------------------------------------------
يعتمد فقط على مكتبة requests وملفات الجلسات في مجلد sessions/
التشغيل:
  python webhook_server.py

للحصول على رابط HTTPS عام تلصقه في «رابط المنفذ الخارجي Webhook»:
  pkg install -y cloudflared
  cloudflared tunnel --url http://localhost:8000
ثم أضف /run في نهاية الرابط، مثال:
  https://xxxx.trycloudflare.com/run
"""
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import requests

SESSIONS_DIR = Path("sessions")
SESSIONS_DIR.mkdir(exist_ok=True)
SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

def shortcode_to_media_id(shortcode: str) -> str:
    media_id = 0
    for ch in shortcode:
        if ch in SHORTCODE_ALPHABET:
            media_id = media_id * 64 + SHORTCODE_ALPHABET.index(ch)
    return str(media_id)

def load_sessions() -> dict[str, requests.Session]:
    sessions: dict[str, requests.Session] = {}
    for f in sorted(SESSIONS_DIR.glob("*.json")):
        saved = json.loads(f.read_text(encoding="utf-8"))
        uname = str(saved.get("username") or f.stem).lstrip("@").lower()
        sid = str(saved.get("sessionid", "")).strip()
        csrf = str(saved.get("csrftoken", "")).strip()
        if len(sid) < 20:
            continue
        s = requests.Session()
        s.headers.update({
            "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest",
            "X-CSRFToken": csrf or "missing",
            "Referer": "https://www.instagram.com/",
        })
        s.cookies.set("sessionid", sid, domain=".instagram.com")
        if csrf:
            s.cookies.set("csrftoken", csrf, domain=".instagram.com")
        sessions[uname] = s
    return sessions

def perform_action(sess: requests.Session, url: str) -> bool:
    m = re.search(r"instagram\\.com/(?:p|reel|tv)/([A-Za-z0-9_-]+)", url)
    if m:
        mid = shortcode_to_media_id(m.group(1))
        r = sess.post(f"https://www.instagram.com/api/v1/web/likes/{mid}/like/", timeout=15)
        return r.status_code == 200 and r.json().get("status") == "ok"
    u = re.search(r"instagram\\.com/([^/?#]+)", url)
    if u:
        info = sess.get("https://www.instagram.com/api/v1/users/web_profile_info/", params={"username": u.group(1)}, timeout=15)
        uid = info.json().get("data", {}).get("user", {}).get("id") if info.status_code == 200 else None
        if uid:
            f = sess.post(f"https://www.instagram.com/api/v1/web/friendships/{uid}/follow/", timeout=15)
            return f.status_code == 200 and f.json().get("status") == "ok"
    return False

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path.split("?")[0] != "/run":
            self.send_response(404); self.end_headers(); return
        length = int(self.headers.get("Content-Length", "0") or 0)
        orders = json.loads(self.rfile.read(length) or b"{}").get("orders", [])
        sessions = load_sessions()
        completed = []
        for o in orders:
            sess = sessions.get(str(o.get("account", "")).lstrip("@").lower())
            if sess and perform_action(sess, str(o.get("url", ""))):
                completed.append({"order_id": o["order_id"], "account": o["account"]})
        body = json.dumps({"completed": completed}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8000"))), Handler).serve_forever()
`;
}

