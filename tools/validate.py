"""Validate CRM Learn content before committing. Prints OK or the problems found."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "content"
problems = []

def load(name):
    try:
        return json.loads((ROOT / name).read_text(encoding="utf-8"))
    except Exception as e:
        problems.append(f"{name}: not valid JSON ({e})")
        return None

manifest = load("manifest.json") or {}
if not isinstance(manifest.get("version"), int):
    problems.append("manifest.version must be an integer")
sections = {s["id"] for s in (load("sections.json") or [])}
ids = set()
for f in manifest.get("files", []):
    if not (ROOT / f).exists():
        problems.append(f"manifest lists missing file {f}")
for f in sorted((ROOT / "cards").glob("*.json")):
    rel = f"cards/{f.name}"
    if rel not in manifest.get("files", []):
        problems.append(f"{rel} is not listed in manifest.files")
    for c in load(rel) or []:
        cid = c.get("id", "?")
        for k in ["id", "section", "topic", "title", "key", "summary", "body"] + ([] if c.get("longform") else ["quiz"]):
            if not c.get(k):
                problems.append(f"{cid}: missing {k}")
        if not re.fullmatch(r"[a-z0-9-]+", cid):
            problems.append(f"{cid}: bad id")
        if cid in ids:
            problems.append(f"{cid}: duplicate id")
        ids.add(cid)
        if c.get("section") != f.stem:
            problems.append(f"{cid}: section {c.get('section')} but file {f.name}")
        if len(str(c.get("summary", "")).split()) > 80:
            problems.append(f"{cid}: summary over 75 words")
        for q in c.get("quiz", []):
            if not (isinstance(q.get("a"), int) and 0 <= q["a"] < len(q.get("o", [])) and q.get("why")):
                problems.append(f"{cid}: bad quiz item")
        for s in c.get("sources", []):
            if not str(s.get("u", "")).startswith("https://"):
                problems.append(f"{cid}: source URL must be https")
news = load("news.json") or []
nids = [n.get("id") for n in news]
if len(nids) != len(set(nids)):
    problems.append("news: duplicate ids")
for n in news:
    for k in ["id", "date", "region", "topic", "title", "summary", "sources"]:
        if not n.get(k):
            problems.append(f"news {n.get('id')}: missing {k}")
    if len(str(n.get("summary", "")).split()) > 75:
        problems.append(f"news {n.get('id')}: summary over 75 words")
dates = [n.get("date", "") for n in news]
if dates != sorted(dates, reverse=True):
    problems.append("news: not sorted newest first")
for m in load("curriculum.json") or []:
    for cid in m.get("cards", []):
        if cid not in ids:
            problems.append(f"curriculum: unknown card {cid}")
if "series.json" in manifest.get("files", []):
    for se in load("series.json") or []:
        for k in ["id", "title", "cards"]:
            if not se.get(k):
                problems.append(f"series {se.get('id')}: missing {k}")
        for cid in se.get("cards", []):
            if cid not in ids:
                problems.append(f"series {se.get('id')}: unknown card {cid}")
for d in manifest.get("deep", []):
    if not (ROOT / "deep" / f"{d}.md").exists():
        problems.append(f"manifest.deep lists {d} but content/deep/{d}.md is missing")
    if d not in ids and d not in nids:
        problems.append(f"deep dive {d} has no matching card")

print("OK" if not problems else "\n".join(problems))
sys.exit(1 if problems else 0)
