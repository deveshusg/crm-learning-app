# CRM Learn: how to add content

This repo feeds Devesh's Android study app **CRM Learn** (Inshorts-style cards on credit risk modelling, regulation and coding). The app downloads everything under `content/` from `main`. Any AI assistant (Claude, Codex, Gemini, …) can add content by following these rules.

## Golden rules
1. **Write in your own words.** Summaries and explanations, never copied paragraphs from articles, books or Medium posts. Link the original in `sources`.
2. **Check facts against primary sources** (regulator text, IFRS, BIS, RBI, PRA, EBA). If a community post is wrong, say so in the card body.
3. **Never break the app:** run `python3 tools/validate.py` before every commit. It must print `OK`.
4. **Always bump `content/manifest.json` → `version` by 1** in the same commit, or phones won't download the change.
5. Commit messages: `content: <what changed>`.

## Files
| File | What it holds |
|---|---|
| `content/manifest.json` | `version` (int), `files` (list), `deep` (ids that have a deep dive) |
| `content/sections.json` | sidebar sections (don't rename ids) |
| `content/cards/<section>.json` | cards for `regulations`, `analytics`, `modelling`, `validation`, `build`, `coding` |
| `content/news.json` | regulatory updates, newest first |
| `content/curriculum.json` | ordered learning path of card ids |
| `content/series.json` | ordered series: deep tracks and notebook walkthroughs |
| `content/cards/walkthrough.json` | cards that walk through Devesh's CRM_Portfolio notebooks (hidden section, reached via Series) |
| `content/backlog.md` | topics waiting to become cards or series steps |
| `content/feeds.json` | live regulator RSS feeds and keyword filter |
| `content/deep/<card-id>.md` | long deep dives (markdown) |

## Card schema (`content/cards/*.json`)
```json
{
  "id": "an-vintage",                 // unique, lowercase, a-z 0-9 and -
  "section": "analytics",             // must match the file name
  "topic": "Portfolio analysis",      // chip filter inside the section; reuse existing topics where possible
  "title": "Vintage analysis",
  "key": "Cohorts by origination date", // big line on the coloured band: a formula, number or 2-5 word idea
  "summary": "≤ 75 words. The Inshorts card text.",
  "body": "Markdown. The 'Read more' page: explanation, worked example, steps, pitfalls.",
  "quiz": [{"q": "Question", "o": ["A", "B", "C", "D"], "a": 1, "why": "Why B is right"}],
  "sources": [{"t": "Title", "u": "https://..."}],
  "level": 1,                          // 1 basic, 2 intermediate, 3 advanced
  "tags": ["duckdb"],
  "origin": "Claude",                  // or "Medium", "GitHub", "RBI", the source type for community-derived cards
  "added": "2026-12-05",
  "notebook": "notebooks/2_portfolio_analysis/01_vintage.ipynb",   // optional: path in deveshusg/CRM_Portfolio
  "code": "optional code block shown with a Copy button"
}
```
- Every card needs at least one quiz question that tests understanding (the app uses it for spaced repetition).
- Quiz options: 3-4, one correct, `a` is the 0-based index.

## News schema (`content/news.json`)
```json
{"id": "n-2026-12-05-short-slug", "date": "2026-12-05", "region": "India|UK|EU|US|Global",
 "topic": "RBI|Basel|IFRS 9|…", "title": "…", "summary": "≤ 75 words, what happened",
 "why": "One or two sentences: why it matters for a credit risk modeller",
 "sources": [{"t": "…", "u": "https://…"}]}
```
Keep the list sorted newest first. Only credit-risk-relevant items (capital, provisioning/ECL, default, models, credit regulation, stress tests). Skip FX, payments and AML unless they change credit risk work.

## Deep dives
Save as `content/deep/<card-id>.md`, add the id to `manifest.deep`, bump `version`. Structure: concept from first principles → worked numeric example → step-by-step practice (code where useful) → common mistakes and what validators check → links to IFRS 9 / Basel / RBI → five interview Q&As.

## Series (depth over breadth)
`series.json` is a list of `{id, group, title, level, color, desc, cards:[ids in order]}`. Two kinds:
- **Expert tracks** (group "Expert tracks"): one skill from basics to expert, each card assuming the previous one. Steps are cards in their normal section (topic = the series name), level 2-3, with worked examples.
- **Notebook walkthroughs** (group "CRM Portfolio walkthrough"): one series per notebook in `deveshusg/CRM_Portfolio`, in notebook order. One card per block of cells: what it does, why, the key syntax, a gotcha, and the real code in `code` (trimmed to the essential lines). Cards go in `cards/walkthrough.json`, ids `wt-<notebook-slug>-NN`, `notebook` set to the path.
Append new steps at the end of a series; never reorder existing ones (progress is tracked by card id).

## Curriculum
`curriculum.json` is a list of modules `{title, cards:[ids]}`. When adding a foundational card, slot it into the right module.

## Building and releasing the app (rarely needed)
Content updates never need a rebuild. To release a new APK: bump `versionCode`/`versionName` in `app/app/build.gradle` and `BuildConfigShim.java`, build with the **same signing key** (otherwise phones can't update in place), put the APK in `releases/`, and set `manifest.app = {code, version, apk, notes}` so the app shows "Update available". See `app/README.md`.

## Library
The Library is files on Devesh's phone (a folder he picked, or files shared into the app). Nothing in it comes from or goes to this repo. Never commit personal or client documents here: the repo is public.
