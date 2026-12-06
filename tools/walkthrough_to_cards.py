"""Turn CRM_Portfolio's docs/WALKTHROUGH.md into CRM Learn cards: one card per code cell, plus an intro
and a take-away card per notebook, an overview series, and the folder tree for the CRM Portfolio screen.

Usage: python3 tools/walkthrough_to_cards.py <path to CRM_Portfolio clone>
Writes content/cards/portfolio.json, content/portfolio.json and the "CRM Portfolio" entries of content/series.json.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "content"
REPO = Path(sys.argv[1])
DOC = (REPO / "docs/WALKTHROUGH.md").read_text(encoding="utf-8")
ADDED = "2026-12-05"
NB_ORDER = sorted(str(p.relative_to(REPO)).replace("\\", "/") for p in (REPO / "notebooks").glob("*/*.ipynb"))
FOLDER_TITLES = {"1_data": "1 · Data", "2_portfolio_analysis": "2 · Portfolio analysis", "3_model_development": "3 · Model development",
                 "4_ifrs9_ecl": "4 · IFRS 9 ECL", "5_model_validation": "5 · Model validation", "6_monitoring": "6 · Monitoring"}


def split_top(doc):
    """Split on level-1 headings that sit outside code fences."""
    parts, cur, fence = [], [], False
    for line in doc.splitlines():
        if line.startswith("```"):
            fence = not fence
        if not fence and line.startswith("# "):
            parts.append(cur); cur = []
        cur.append(line)
    parts.append(cur)
    return ["\n".join(p) for p in parts if p]


def plain(md, words):
    t = re.sub(r"```.*?```", " ", md, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    t = re.sub(r"^\s*\|.*$", " ", t, flags=re.M)
    t = re.sub(r"[*`>#]", "", t)
    t = re.sub(r"\$([^$]+)\$", r"\1", t)
    t = re.sub(r"\s+", " ", t).strip()
    w = t.split(" ")
    return " ".join(w[:words]) + ("…" if len(w) > words else "")


def cells_of(section):
    """Yield (kind, number, text) for each '#### Cell N · kind' block, fence-aware."""
    out, cur, fence = [], None, False
    for line in section.splitlines():
        if line.startswith("```"):
            fence = not fence
        m = None if fence else re.match(r"^#### Cell (\d+) · (code|markdown)", line)
        if m:
            if cur: out.append(cur)
            cur = [m.group(2), int(m.group(1)), []]
            continue
        if cur is not None: cur[2].append(line)
    if cur: out.append(cur)
    return [(k, n, "\n".join(t).strip()) for k, n, t in out]


def parse_code_cell(text):
    code = re.search(r"```python\n(.*?)\n```", text, flags=re.S)
    output = re.search(r"<details><summary>[^<]*</summary>\s*```text\n(.*?)\n```\s*</details>", text, flags=re.S)
    explained = text.split("**Explained.**", 1)[1].strip() if "**Explained.**" in text else ""
    return (code.group(1) if code else ""), (output.group(1) if output else ""), explained


def card(cid, topic, title, key, summary, body, nb, code=None, level=2):
    c = {"id": cid, "section": "portfolio", "topic": topic, "title": title, "key": key, "summary": summary, "body": body,
         "quiz": [], "sources": [], "level": level, "tags": ["crm-portfolio"], "origin": "Claude", "added": ADDED, "notebook": nb, "longform": True}
    if code: c["code"] = code
    return c


cards, series, covered = [], [], {}
tops = split_top(DOC)
header = tops[0]

# ---- overview series from the document's own front matter ----
ov = []
for h2 in re.split(r"\n(?=## )", header):
    m = re.match(r"## (.+)", h2)
    if not m or m.group(1) in ("Contents",): continue
    name, text = m.group(1).strip(), h2.split("\n", 1)[1].strip()
    cid = "pf-ov-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40]
    rows = [l for l in text.splitlines() if l.startswith("|") and not set(l) <= set("|- ")][1:6]
    fallback = name + ": " + "; ".join(" ".join(x.strip(" *`") for x in r.strip("|").split("|")[:2]) for r in rows)
    ov.append(card(cid, "Project overview", name, name, plain(text, 60) or plain(fallback, 60), text, "docs/WALKTHROUGH.md", level=1))
cards += ov
series.append({"id": "pf-overview", "group": "CRM Portfolio", "title": "Project overview", "level": "Start here", "color": "#24425c",
               "desc": "What the project is, house rules, glossary and the headline full-data results.", "cards": [c["id"] for c in ov], "path": "docs/WALKTHROUGH.md"})

# ---- one series per notebook ----
for sec in tops[1:]:
    m = re.match(r"# (\d\.\d\d) (.+)", sec)
    if not m: continue
    num, name = m.group(1), m.group(2).strip()
    nbm = re.search(r"\*Notebook:\* `([^`]+)`", sec)
    nb = nbm.group(1) if nbm else ""
    slug = num.replace(".", "")
    intro = sec.split("## Cell by cell", 1)[0].split("\n", 1)[1]
    intro = re.sub(r"\*Notebook:\*[^\n]*\n", "", intro).strip()
    take = sec.split("## What to take away", 1)[1].split("\n---", 1)[0].strip() if "## What to take away" in sec else ""
    body = sec.split("## Cell by cell", 1)[1].split("## What to take away", 1)[0] if "## Cell by cell" in sec else ""
    items = [card(f"pf-{slug}-intro", f"{num} {name}", f"What {num} {name} is for", "Start here", plain(intro, 65), intro, nb, level=1)]
    topic, pending_md = "Setup", []
    for kind, n, text in cells_of(body):
        if kind == "markdown":
            quote = "\n".join(l[2:] if l.startswith("> ") else (l[1:] if l.startswith(">") else l) for l in text.split("**Explained.**")[0].strip().splitlines())
            hm = re.match(r"#{2,3} (.+)", quote.strip())
            if hm and not quote.strip().startswith("# "): topic = hm.group(1).strip()
            if quote.strip().startswith("# "):  # the notebook's title cell: already covered by the intro card
                continue
            pending_md.append((quote.strip(), text.split("**Explained.**", 1)[1].strip() if "**Explained.**" in text else ""))
            continue
        code, output, explained = parse_code_cell(text)
        first = next((l.strip("# ").strip() for l in code.splitlines() if l.strip().startswith("#")), f"Cell {n}")
        title = first[:110] if first else f"Cell {n}"
        parts = []
        for q, ex in pending_md:
            if q: parts.append("> " + q.replace("\n", "\n> "))
            if ex: parts.append(ex)
        parts.append(f"```python\n{code}\n```")
        if output: parts.append(f"**Output on the full data**\n\n```text\n{output}\n```")
        if explained: parts.append(f"**Explained.** {explained}")
        summary = plain(explained, 60) if explained else plain(" ".join(q for q, _ in pending_md), 60) or title
        items.append(card(f"pf-{slug}-c{n:03d}", topic, title, f"Cell {n}", summary, "\n\n".join(parts), nb, code=code))
        pending_md = []
    if take:
        items.append(card(f"pf-{slug}-takeaway", f"{num} {name}", f"{num}: what to take away", "Take-aways", plain(take, 65), take, nb, level=1))
    cards += items
    covered[nb] = f"pf-{slug}"
    series.append({"id": f"pf-{slug}", "group": "CRM Portfolio", "title": f"{num} {name}", "level": f"{len(items)} cards, cell by cell",
                   "color": "#24425c", "desc": plain(intro, 30), "cards": [c["id"] for c in items], "path": nb})

# ---- hand-written notebook series (5.x validation, cards in cards/walkthrough.json) survive regeneration ----
old_series = json.loads((ROOT / "series.json").read_text(encoding="utf-8"))
new_ids = {s["id"] for s in series}
kept = [s for s in old_series if s.get("group") == "CRM Portfolio" and s["id"] not in new_ids
        and s.get("path") and s["path"] not in covered]
for s in kept:
    covered[s["path"]] = s["id"]

# ---- folder tree for the CRM Portfolio screen ----
tree =[{"folder": "Start here", "files": [{"path": "docs/WALKTHROUGH.md", "title": "Project overview", "series": "pf-overview"}]}]
for nb in NB_ORDER:
    folder = nb.split("/")[1]
    if not tree or tree[-1]["folder"] != FOLDER_TITLES.get(folder, folder):
        tree.append({"folder": FOLDER_TITLES.get(folder, folder), "files": []})
    sid = covered.get(nb)
    sec_no = folder.split("_")[0] + "." + Path(nb).stem.split("_")[0]
    nice = next((x["title"] for x in series if x.get("path") == nb), None) or (sec_no + " " + " ".join(Path(nb).stem.split("_")[1:]).capitalize())
    tree[-1]["files"].append({"path": nb, "title": nice, "series": sid})
quick = {"path": "notebooks/1_data/01_data_foundation.ipynb", "title": "1.01 Quick tour: 20 cards with quizzes", "series": "walk-1-01"}
tree[1]["files"].insert(1, quick)

extra = ROOT / "portfolio_quiz.json"   # {card_id: [quiz items]}: hand-written questions that survive regeneration
if extra.exists():
    qz = json.loads(extra.read_text(encoding="utf-8"))
    for c in cards:
        if c["id"] in qz: c["quiz"] = qz[c["id"]]
for c in cards:
    assert re.fullmatch(r"[a-z0-9-]+", c["id"]), c["id"]
assert len({c["id"] for c in cards}) == len(cards)
(ROOT / "cards/portfolio.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1), encoding="utf-8")
(ROOT / "portfolio.json").write_text(json.dumps({"repo": "deveshusg/CRM_Portfolio", "tree": tree}, ensure_ascii=False, indent=1), encoding="utf-8")
old = [s for s in old_series if s.get("group") != "CRM Portfolio"]
(ROOT / "series.json").write_text(json.dumps(series + kept + old,ensure_ascii=False, indent=1), encoding="utf-8")
print(len(cards), "cards;", len(series), "series;", sum(1 for f in [x for t in tree for x in t["files"]] if f["series"]), "files with cards")
