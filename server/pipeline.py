"""CRM Learn daily pipeline for the home-server laptop.

Collects regulator news and public data, writes cards into the crm-learning-app repo, validates, pushes.
No AI is needed. If a free Gemini (or Groq) API key is set in config.env, it is used only to tidy the
news summary, and every number or date it writes is checked against the source text; anything that
fails the check falls back to the regulator's own opening sentences.

Run:  python3 pipeline.py            (normal daily run)
      python3 pipeline.py --dry-run  (do everything except commit and push)
"""
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

HOME = Path(__file__).resolve().parent
REPO = Path(os.environ.get("CRM_REPO", HOME / "repo"))
CONTENT = REPO / "content"
STATE = HOME / "state.json"
LOG_DIR = HOME / "logs"
TODAY = dt.date.today().isoformat()
DRY = "--dry-run" in sys.argv
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) CRMLearnServer/1.0"}
MAX_NEWS_PER_RUN = 5


# ---------------------------------------------------------------- helpers
def load_env():
    f = HOME / "config.env"
    if f.exists():
        for line in f.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def env(name):
    v = os.environ.get(name, "").strip()
    return "" if v.startswith("PASTE_") else v


LOG_DIR.mkdir(exist_ok=True)
LOG = open(LOG_DIR / f"{TODAY}.log", "a", encoding="utf-8")


def log(*a):
    msg = f"[{dt.datetime.now():%H:%M:%S}] " + " ".join(str(x) for x in a)
    print(msg)
    LOG.write(msg + "\n")
    LOG.flush()


def http(url, data=None, headers=None, timeout=30):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def git(*args, check=True):
    r = subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"git {' '.join(args)} failed: {r.stderr.strip()[:300]}")
    return r.stdout.strip()


def notify(title, text):
    topic = env("NTFY_TOPIC")
    if not topic:
        return
    try:
        http(f"https://ntfy.sh/{urllib.parse.quote(topic)}", data=text.encode(), headers={"Title": title})
    except Exception as e:
        log("ntfy failed:", e)


def jload(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return default


def jsave(path, obj):
    Path(path).write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------------------------------------------------------------- repo
def sync_repo():
    token = env("GITHUB_TOKEN")
    url = f"https://x-access-token:{token}@github.com/deveshusg/crm-learning-app.git" if token else "https://github.com/deveshusg/crm-learning-app.git"
    if not (REPO / ".git").exists():
        log("cloning repo")
        subprocess.run(["git", "clone", "--depth", "50", url, str(REPO)], check=True, capture_output=True)
    else:
        git("remote", "set-url", "origin", url)
        git("fetch", "--depth", "50", "origin", "main")
        git("reset", "--hard", "origin/main")
    git("config", "user.name", "CRM Learn server")
    git("config", "user.email", "crm-learn-server@users.noreply.github.com")


# ---------------------------------------------------------------- news
TOPIC_RULES = [("ECL", r"expected credit loss|\becl\b|provisioning|asset classification"), ("Basel", r"basel|capital adequacy|\brwa\b|risk.weight|capital requirement|leverage ratio|output floor"),
               ("IFRS 9", r"ifrs ?9|impairment"), ("Stress testing", r"stress test"), ("NBFC", r"\bnbfc|non-banking"), ("Lending", r"lending|loan|credit"),
               ("Liquidity", r"liquidity|\blcr\b|nsfr"), ("Model risk", r"model risk|internal model|\birb\b")]
NOISE = r"primary dealer|liquidity adjustment facility|\blaf\b|survey|insurance|insurer|ways and means|standing deposit|marginal standing|open market operation|variable rate|foreign exchange|fema|non-resident investment|currency chest|coin|banknote|payment system|upi|auction result|money market operations|treasury bill|government securit|forex|kyc"


def guess_topic(title):
    t = title.lower()
    for name, rx in TOPIC_RULES:
        if re.search(rx, t):
            return name
    return "Regulation"


def fetch_feeds(feeds, keywords):
    items = []
    for f in feeds:
        try:
            root = ET.fromstring(http(f["url"]).lstrip(b"\xef\xbb\xbf"))
        except Exception as e:
            log("feed failed:", f["name"], e)
            continue
        for it in root.iter("item"):
            title = (it.findtext("title") or "").strip()
            link = (it.findtext("link") or "").strip().replace("http://", "https://", 1)
            if not title or not link:
                continue
            low = title.lower()
            if re.search(NOISE, low) or not any(k in low for k in keywords):
                continue
            items.append({"feed": f["name"], "region": f["region"], "title": title, "link": link,
                          "pub": (it.findtext("pubDate") or "").strip(), "desc": re.sub("<[^>]+>", " ", it.findtext("description") or "")})
    return items


def page_text(url):
    try:
        raw = http(url, timeout=40)
    except Exception as e:
        log("  page fetch failed:", e)
        return ""
    if url.lower().endswith(".pdf") or raw[:4] == b"%PDF":
        try:
            from pypdf import PdfReader
            import io
            pdf = PdfReader(io.BytesIO(raw))
            return "\n".join((p.extract_text() or "") for p in pdf.pages[:6])
        except Exception:
            return ""
    try:
        import trafilatura
        return trafilatura.extract(raw.decode("utf-8", "ignore")) or ""
    except Exception:
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw.decode("utf-8", "ignore")))


def clean_lead(text, title):
    """Regulator pages start with menus, reference numbers and addresses. Keep the first real sentences."""
    keep = []
    for line in re.split(r"\n+|\s\|\s", text):
        line = line.strip(" |()")
        if len(line.split()) < 8 or line.lower() == title.lower() or re.search(r"cookie|javascript|skip to main", line, re.I):
            continue
        if re.match(r"^(RBI/|Ref|No\.|Date\s*:|All |Madam|Sir|Dear|The Chairman|Notifications|Press Releases)", line):
            continue
        line = re.sub(r"^(Madam\s*/\s*Sir|Dear Sir/Madam)[,.]?\s*", "", line)
        keep.append(re.sub(r"footnote \[\d+\]", "", line))
        if sum(len(k.split()) for k in keep) > 80:
            break
    return " ".join(keep)


def first_words(text, n):
    words = re.sub(r"\s+", " ", text).strip().split(" ")
    return " ".join(words[:n]) + ("…" if len(words) > n else "")


PROMPT = """You summarise one bank-regulation document for a credit risk modeller. Use ONLY the source text below.
Do not add any fact, number, date or name that is not in the source. If the source does not say something, leave it out.
Reply with JSON only: {{"title": "<= 12 words", "summary": "<= 70 words: what changed, for whom, from when", "why": "<= 35 words: why it matters for credit risk modelling, capital or provisioning", "status": "final|draft|consultation|speech|other"}}

Source title: {title}
Source text:
{text}"""


def ask_ai(title, text):
    prompt = PROMPT.format(title=title, text=text[:12000])
    key = env("GEMINI_API_KEY")
    if key:
        model = env("GEMINI_MODEL") or "gemini-flash-latest"
        try:
            body = json.dumps({"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"}}).encode()
            r = json.loads(http(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}", data=body, headers={"Content-Type": "application/json"}, timeout=60))
            return json.loads(r["candidates"][0]["content"]["parts"][0]["text"]), "Gemini"
        except Exception as e:
            log("  Gemini failed:", str(e)[:200])
    key = env("GROQ_API_KEY")
    if key:
        model = env("GROQ_MODEL") or "llama-3.3-70b-versatile"
        try:
            body = json.dumps({"model": model, "temperature": 0.1, "response_format": {"type": "json_object"}, "messages": [{"role": "user", "content": prompt}]}).encode()
            r = json.loads(http("https://api.groq.com/openai/v1/chat/completions", data=body, headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"}, timeout=60))
            return json.loads(r["choices"][0]["message"]["content"]), "Groq"
        except Exception as e:
            log("  Groq failed:", str(e)[:200])
    return None, None


def grounded(ai, source):
    """Every number or year the model wrote must appear in the source text."""
    src = re.sub(r"\s+", " ", source.lower())
    for field in ("title", "summary", "why"):
        for tok in re.findall(r"\d[\d,.]*%?", str(ai.get(field, ""))):
            core = tok.rstrip(".,")
            if core and core not in src and core.replace(",", "") not in src.replace(",", ""):
                return False, core
    return True, None


def build_news(cfg, news):
    have = {s["u"] for n in news for s in n.get("sources", [])} | {n["title"].lower() for n in news}
    state = jload(STATE, {"seen": []})
    fresh = [i for i in fetch_feeds(cfg["feeds"], cfg["keywords"]) if i["link"] not in have and i["title"].lower() not in have and i["link"] not in state["seen"]]
    order = [t for t, _ in TOPIC_RULES] + ["Regulation"]
    fresh.sort(key=lambda i: order.index(guess_topic(i["title"])))
    log(f"{len(fresh)} new relevant feed items")
    added = []
    for it in fresh[:MAX_NEWS_PER_RUN]:
        log("  →", it["title"][:90])
        text = page_text(it["link"]) or it["desc"]
        ai, engine = ask_ai(it["title"], text) if len(text) > 200 else (None, None)
        ok, bad = grounded(ai, text) if ai else (False, None)
        if ai and not ok:
            log(f"  {engine} summary rejected: '{bad}' is not in the source")
        try:
            date = dt.datetime.strptime(it["pub"][:16].strip(), "%a, %d %b %Y").date().isoformat()
        except Exception:
            date = TODAY
        slug = re.sub(r"[^a-z0-9]+", "-", it["title"].lower()).strip("-")[:40]
        card = {"id": f"n-{date}-{slug}-{hashlib.md5(it['link'].encode()).hexdigest()[:5]}", "date": date, "region": it["region"], "topic": guess_topic(it["title"]),
                "title": (ai["title"] if ok else it["title"])[:140],
                "summary": first_words(ai["summary"] if ok else (clean_lead(text, it["title"]) or it["desc"] or it["title"]), 70),
                "why": (ai.get("why", "") if ok else f"Raw item from {it['feed']}: open the source to read it in full."),
                "sources": [{"t": it["feed"], "u": it["link"]}], "origin": engine if ok else "Auto (no AI)"}
        if ok and ai.get("status") in ("draft", "consultation"):
            card["title"] = "Draft: " + card["title"] if not card["title"].lower().startswith("draft") else card["title"]
        added.append(card)
        state["seen"].append(it["link"])
    state["seen"] = state["seen"][-2000:]
    jsave(STATE, state)
    return added


# ---------------------------------------------------------------- data cards (no AI at all)
WB = [  # World Bank API: free, no key. (indicator, title, unit)
    ("FB.AST.NPER.ZS", "Bank non-performing loans to gross loans", "%"),
    ("FR.INR.LEND", "Lending interest rate", "%"),
    ("FS.AST.PRVT.GD.ZS", "Domestic credit to private sector", "% of GDP"),
    ("FB.BNK.CAPA.ZS", "Bank capital to assets ratio", "%"),
]
COUNTRIES = [("IND", "India"), ("GBR", "UK"), ("USA", "US")]
FRED = [("UNRATE", "US unemployment rate", "%"), ("MORTGAGE30US", "US 30-year mortgage rate", "%"), ("DRSFRMACBS", "US mortgage delinquency rate (banks)", "%")]


def wb_series(country, ind):
    d = json.loads(http(f"https://api.worldbank.org/v2/country/{country}/indicator/{ind}?format=json&per_page=40"))
    pts = sorted((int(x["date"]), round(x["value"], 2)) for x in d[1] if x["value"] is not None)
    return pts[-12:]


def fred_series(sid, key):
    d = json.loads(http(f"https://api.stlouisfed.org/fred/series/observations?series_id={sid}&api_key={key}&file_type=json&frequency=a&observation_start=2010-01-01"))
    return [(int(o["date"][:4]), round(float(o["value"]), 2)) for o in d["observations"] if o["value"] not in (".", "")][-12:]


def data_card(cid, title, unit, place, pts, source, url):
    first, last = pts[0], pts[-1]
    prev = pts[-2] if len(pts) > 1 else last
    change = round(last[1] - prev[1], 2)
    direction = "up" if change > 0 else "down" if change < 0 else "unchanged"
    fmt = lambda v: f"{v}{unit}" if unit.startswith("%") else f"{v} {unit}"
    summary = (f"{place}: {title.lower()} was {fmt(last[1])} in {last[0]}, {direction} {abs(change)} points from {prev[0]}, "
               f"against {fmt(first[1])} in {first[0]}. Source: {source}, refreshed automatically by your home server.")
    return {"id": cid, "section": "data", "topic": place, "title": f"{place}: {title}", "key": f"{fmt(last[1])} ({last[0]})",
            "summary": summary,
            "body": f"| Year | {title} ({unit}) |\n|---|---|\n" + "\n".join(f"| {y} | {v} |" for y, v in reversed(pts)) +
                    f"\n\n**How to read it:** look at the direction and the level against history, not one year alone. Asset quality, rates and credit growth feed straight into PD calibration, macro scenarios and IFRS 9 forward-looking adjustments.\n\nData: [{source}]({url}).",
            "quiz": [], "sources": [{"t": source, "u": url}], "level": 1, "tags": ["data", place.lower()], "origin": "Auto (no AI)", "added": TODAY, "longform": True,
            "viz": {"type": "line", "x": [str(y)[2:] for y, _ in pts], "series": [{"name": place, "y": [v for _, v in pts]}], "ylabel": unit, "note": f"{source}, {pts[0][0]}–{pts[-1][0]}"}}


def build_data():
    cards = []
    for ind, title, unit in WB:
        for code, place in COUNTRIES:
            try:
                pts = wb_series(code, ind)
                if len(pts) >= 3:
                    cards.append(data_card(f"data-wb-{ind.lower().replace('.', '-')}-{code.lower()}", title, unit, place, pts, "World Bank", f"https://data.worldbank.org/indicator/{ind}?locations={code[:2]}"))
            except Exception as e:
                log("  World Bank failed:", ind, code, e)
    key = env("FRED_API_KEY")
    for sid, title, unit in FRED if key else []:
        try:
            pts = fred_series(sid, key)
            if len(pts) >= 3:
                cards.append(data_card(f"data-fred-{sid.lower()}", title.replace("US ", ""), unit, "US", pts, "FRED, St. Louis Fed", f"https://fred.stlouisfed.org/series/{sid}"))
        except Exception as e:
            log("  FRED failed:", sid, e)
    log(f"{len(cards)} data cards")
    return cards


# ---------------------------------------------------------------- main
def main():
    load_env()
    started = time.time()
    try:
        sync_repo()
        manifest = jload(CONTENT / "manifest.json", {})
        cfg = jload(CONTENT / "feeds.json", {"feeds": [], "keywords": []})
        news = jload(CONTENT / "news.json", [])

        new_news = build_news(cfg, news)
        if new_news:
            news = sorted(news + new_news, key=lambda n: n["date"], reverse=True)
            jsave(CONTENT / "news.json", news)

        data_cards = build_data()
        changed_data = False
        if data_cards:
            old = jload(CONTENT / "cards/data.json", [])
            strip = lambda cs: json.dumps([{k: v for k, v in c.items() if k != "added"} for c in cs], sort_keys=True)
            if strip(old) != strip(data_cards):
                jsave(CONTENT / "cards/data.json", data_cards)
                changed_data = True
            if "cards/data.json" not in manifest.get("files", []):
                manifest["files"].append("cards/data.json")
            secs = jload(CONTENT / "sections.json", [])
            if not any(s["id"] == "data" for s in secs):
                at = next((i for i, s in enumerate(secs) if s["id"] == "library"), len(secs))
                secs.insert(at, {"id": "data", "name": "Market data", "group": "Updates & mine", "color": "#2e6f8e"})
                jsave(CONTENT / "sections.json", secs)

        if not new_news and not changed_data:
            log("nothing new today")
            return
        manifest["version"] = int(manifest.get("version", 0)) + 1
        manifest["updated"] = TODAY
        jsave(CONTENT / "manifest.json", manifest)

        v = subprocess.run([sys.executable, str(REPO / "tools/validate.py")], capture_output=True, text=True)
        if v.returncode:
            raise RuntimeError("validation failed, nothing pushed:\n" + v.stdout[-800:])
        msg = f"content: server update {TODAY} ({len(new_news)} news, {'data refreshed' if changed_data else 'data unchanged'})"
        if DRY:
            log("dry run: would commit:", msg)
            return
        if not env("GITHUB_TOKEN"):
            log("no GITHUB_TOKEN in config.env yet: changes kept on this laptop only")
            notify("CRM Learn server", "Ran fine, but can't push yet: add GITHUB_TOKEN to config.env")
            return
        git("add", "-A", "content")
        git("commit", "-q", "-m", msg)
        for attempt in range(3):
            r = subprocess.run(["git", "-C", str(REPO), "push", "-q", "origin", "HEAD:main"], capture_output=True, text=True)
            if r.returncode == 0:
                break
            log("push rejected, rebasing:", r.stderr.strip()[:200])
            git("pull", "--rebase", "-q", "origin", "main")
        else:
            raise RuntimeError("push failed three times")
        log("pushed:", msg)
        notify("CRM Learn", f"{len(new_news)} new regulatory update(s)" + (", market data refreshed" if changed_data else ""))
    except Exception as e:
        log("FAILED:", e)
        notify("CRM Learn server failed", str(e)[:300])
        raise
    finally:
        log(f"done in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
