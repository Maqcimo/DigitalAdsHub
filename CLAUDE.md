# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**DigitalAdsHub** — French-language reference site for digital advertising specs, restrictions, and benchmarks targeting the French market. Audience: media buyers and agency staff at Øconnection (oconnection.fr).

- All user-facing content is in **French**, professional media-buying tone.
- Technical platform terms stay in English (Performance Max, Demand Gen, in-market, lookalike…).
- The character **Ø** is a brand marker — "Øverview", "Øconnection", **"Recø.ai"**. Never substitute with "O".
- **Recø.ai** (nav entry with a "NOUVEAU" pill): an AI brief-to-media-recommendation feature. The AI explains the plan (networks, split, formats, calendar); a deterministic engine computes every number from the benchmarks. See the "Recø.ai" subsection under Architecture.

## Architecture

Zero-build, vanilla JS/CSS/HTML — no npm, no bundler, no framework.

```
index.html              ← Single HTML shell; all page containers pre-declared
assets/
  js/app.js             ← All logic + all inline data
  js/modal.js           ← Reusable detail-modal component (Programmatique / Google Ads)
  js/reco-engine.js     ← Recø.ai's pure calculation engine (no DOM, runnable in Node)
  js/reco.js            ← Recø.ai page: form, API calls, results rendering
  css/style.css         ← All styles
  data/overviews.json   ← Øverview PDF metadata (lazy-loaded)
  data/benchmarks.json  ← Benchmark data by sector (lazy-loaded; see Recø.ai section)
  pdf/                  ← PDF files served as static files, loaded on demand
  img/                  ← Static images (WebP preferred, loading="lazy" below the fold)
api/                     ← Vercel serverless functions (Recø.ai only — see Recø.ai section)
  parse-brief.js
  reco.js
  prompts/*.md
  _lib/
tests/
  reco-engine.test.js   ← node tests/reco-engine.test.js (no framework)
```

### Data model (`app.js`)

All content is inline JS constants — no API, no CMS:

| Constant | Content |
|---|---|
| `P` | 11 Social Ads platforms (facebook, instagram, youtube, tiktok, linkedin, snapchat, reddit, pinterest, x, twitch, bereal). Each has `formats[]`, `restrictions[]`, `kpi{}`, `pixel{}`. |
| `PROG_LEVIERS` | 7 programmatic channels (Vidéo Online, BVOD, AVOD, SVOD, Display, Audio, DOOH) |
| `GADS_CAMPAGNES` | 5 Google Ads campaign types |
| `BM` | Benchmark data by sector — loaded from `assets/data/benchmarks.json` (see Recø.ai section), starts as an empty-platforms shell until the fetch resolves |
| `METRICS_DATA` | Key metrics definitions |
| `TRAPS_DATA` | Common pitfalls |
| `LEGAL_DATA` | Legal/compliance rules |
| `STICKERS` | Interactive stickers list (Facebook/Instagram) |

### Navigation & routing

Nav order (left to right): **Accueil → Social Ads → Programmatique → Google Ads → Benchmarks → Øverview → Recø.ai**

- Hash-based routing: `applyRoute(hash)` on load, `nav(page)` for in-app navigation.
- Pages rendered once and cached: `_rendered` Set (global pages) + `_platCache` Set (platform pages).
- `GLOBAL_PAGES` array lists all non-platform page IDs.
- `renderGlobal(page)` dispatches global pages; `renderPlatformAll(p)` renders a platform.
- Platform pages have 4 tabs (Formats / Restrictions / KPI / Pixel): `openPlatform(p, tab)` + `switchTab(tab)`.
- Home (`renderHome()`) is not in `GLOBAL_PAGES` — it's rendered directly at boot and re-rendered once `overviews.json` resolves (for the stats row and Øverview bento tile).

### Detail modal (`modal.js`)

Programmatique and Google Ads cards open a shared, reusable modal instead of inline content:

- `openDetailModal(items, idx, baseHash)` renders the modal from a normalized item shape: `{hash, num, groupName, tag, title, defLabel, defText, placementsLabel, placementsList, ciblageList, interet, exemples}`. `interet`/`exemples` sections only render when present (Google Ads items pass `null`).
- Build the normalized list with `_progModalItems()` / `_gadsModalItems()` in `app.js`; `slugify(name)` generates each item's hash (`prog-bvod`, `gads-campagne-sea`).
- `openCardModal(base, idx)` is the click entry point (card or search result); it ensures the underlying page is rendered/shown first via `showProgGadsPage(base)`.
- Deep links (`#prog-bvod`) are handled in `applyRoute()` before the `GLOBAL_PAGES` check, via `openModalByHash(hash, base)`.
- Focus handling: `_modalLastFocused` is only captured on the *first* open, not on internal prev/next navigation (`openDetailModal(..., preserveFocus=true)`) — otherwise Esc returns focus to whatever was focused inside the modal instead of the triggering card.
- To add a field to the modal (e.g. a new section), extend the normalized item shape in both `_progModalItems()`/`_gadsModalItems()` and the template in `modal.js`.

### Search

`buildSearchIdx()` indexes all content at load; `doSearch(q)` queries it with accent- and case-insensitive fuzzy matching. Any new section's content must be added to the index.

### Øverview section

- Preset overviews: metadata in `assets/data/overviews.json`, PDFs in `assets/pdf/`.
- User-uploaded overviews: stored as base64 in `localStorage`.
- `viewOverview(i)` handles **both** paths (file path for presets, base64 for uploads) — preserve both code paths.
- New Øverview workflow: copy PDF to `assets/pdf/`, add entry at the **top** of `overviews.json` (newest first), keep numbering and date format consistent with existing entries.

### Recø.ai

Brief → structured fields (AI) → media plan (AI, qualitative only) → volumes and costs (deterministic engine). The split between "what the AI decides" and "what the engine computes" is enforced by the API's JSON schema, not just convention — `api/reco.js`'s schema has no field for any number except `sharePercent`, so the AI is structurally incapable of returning a volume or a cost.

**Files:**
- `assets/js/reco-engine.js` — pure functions (`computeReco`, `getNetworkBenchmark`, `daysBetween`, `withRange`). No DOM, no network, runnable in Node — `node tests/reco-engine.test.js` is the regression test. Takes `benchmarks` (the parsed `benchmarks.json`) as an explicit argument rather than reading a global, so it works identically in the browser and in tests.
- `assets/js/reco.js` — the page: form state (`_recoState`), localStorage persistence (`sah_reco_state`, `sah_reco_prefill`), calls to `/api/parse-brief` and `/api/reco`, and all results rendering. `renderReco()` is the entry point called by `renderGlobal('reco')`.
- `api/parse-brief.js` / `api/reco.js` — Vercel serverless functions (plain `module.exports = async (req, res) => …`, no SDK, calls OpenAI via `fetch`). Shared helpers in `api/_lib/`: `openai.js` (the fetch wrapper + 20s timeout), `rateLimit.js` (best-effort in-memory per-IP limit), `context-data.js` (a small hand-maintained copy of platform formats + legal highlights given to the AI as context — **not** read from `app.js`, since `app.js` executes DOM calls at load time and can't be `require()`d server-side; keep `context-data.js` loosely in sync when `P`/`LEGAL_DATA` change materially).
- `api/prompts/parse-brief.md` / `api/prompts/reco.md` — the system prompts, in French, as plain Markdown. Edit these directly; no code change needed.

**To edit the engine's behavior:** the `CONFIG` object at the top of `reco-engine.js` — `rangePercent` (±20% default), `minDailyBudgetByNetwork` (triggers the low-budget warning), `defaultSplitByObjective` (fallback split used when no network split is given, e.g. AI unavailable).

**To edit the benchmarks:** `assets/data/benchmarks.json` directly — same file backs both the Benchmarks page/home bars (via `app.js`'s `BM`) and the Recø.ai engine (via `api/reco.js`'s `ALLOWED_NETWORKS`, derived from this file, and the browser's own fetch of it into `BM`). Adding a network here automatically becomes selectable in Recø.ai's network pills and in the AI's allowed-networks list — no other code change needed.

**Front-end/back-end contract:** the front end sends `{sector, budgetHT, startDate, endDate, zone, target, objectives, assets, networksWanted, networksExcluded, rawBrief}` to both endpoints; both always respond `200` with the expected shape or a generic-French-message error object `{error:true, code, message}` (never a raw exception) — `reco.js` treats any `error:true` or unparsable response as "AI unavailable" and falls back to `RecoEngine.computeReco()` with the engine's own default split, showing a clear banner. A failed `fetch()` itself (not even an HTTP response — e.g. `/api` doesn't exist, as on a static-only host) is detected separately and shown as "Recø.ai fonctionne sur la version Vercel du site."

## Development

No build step. Serve locally with:

```bash
python3 -m http.server 8080
```

Recø.ai's `/api` routes only run on Vercel (`vercel dev` locally, or the deployed preview/prod URL) — they 404/don't exist under the plain static server above, which `reco.js` handles gracefully (see Recø.ai section). They need `OPENAI_API_KEY` and `OPENAI_MODEL` set (see `.env.example`); never commit real values.

## Critical: file size constraint

`index.html` was reduced from ~11.9 MB to under 200 KB. **It must never exceed 250 KB.**

- **Never** embed PDFs, images, fonts, or large data blobs as base64 in `index.html`.
- Before committing any change to `index.html`, check its size: `wc -c index.html`. Flag it if > 250 KB.

## Design system — "Signal"

**Fonts:** Space Grotesk 500/600/700 (`var(--f-display)`) for headings, big numbers, and the logo; Inter 400/500/600/700 (`var(--f-body)`) for everything else. Headings use negative letter-spacing (`-.02em` to `-.035em`, set globally on `h1,h2,h3`).

**Key CSS variables** (full set in `assets/css/style.css` `:root`):
```
--bg:#F6F5F2        --surface:#fff      --ink:#111111       --ink-2:#1B1B1B
--line:#E4E0D9      --line-soft:#EEEAE4 --chip:#F1EEE9      --seg:#EAE6E0
--text-2:#3B3732    --muted:#615C55     --on-dark:#C4BEB6   --on-dark-muted:#A8A29A
--accent:#CF3209    --accent-text:#B42A06 (accent on light) --accent-on-dark:#FF6A3D --accent-tint:#FBE9E3
--ok / --warn / --err (+ -bg variants, unchanged from the previous system)
--radius-s:10px (buttons/inputs) --radius-m:14px --radius-l:20px (cards) --radius-xl:24px (large panels) --radius-pill:999px
```
Platform brand colors (`--fb`, `--ig`, `--yt`, `--tt`, `--li`, `--sc`, `--rd`, `--pt` + `-bg` variants) are untouched by the Signal system — they're per-platform accents, not part of the core palette.

**Card hover:** border becomes `var(--ink)` + `translateY(-2px)`. No box-shadow on cards — shadow (`--sh` / `--sh-lg`) is reserved for floating UI (dropdowns, the detail modal). Focus-visible: `3px solid var(--accent)` globally (`2px` offset), `#fff` on dark surfaces (`#topbar`).

**Reusable components** (always prefer these over new classes):

| Pattern | Classes |
|---|---|
| Eyebrow label (dot + uppercase caption above an H1) | `.eyebrow` + `.eyebrow-dot` (use `.eyebrow-on-dark` / `#topbar .eyebrow` on dark backgrounds) |
| Page header | `.page-head` (`.eyebrow` + `h1` + intro `p`) — every page uses this |
| Pills / chips | `.pill` (neutral), `.p-link`, segmented control: `.seg` / `.seg button` / `.seg button.active` |
| Cards (content) | `.fmt-card`, `.m-card`, `.kpi-card`, `.p-card`, `.lever-card` (Programmatique/Google Ads), `.bento-tile` (home) |
| Tags / badges | `.tag .tag-ok/.tag-warn/.tag-err/.tag-n` |
| Notice banners | `.notice .notice-info/.notice-warn/.notice-ok` (icon span uses `ICON_INFO`/`ICON_WARN`/`ICON_OK`, see below) |
| Recommendation block | `.reco` |
| Sub-tabs (platform page tabs) | `.sub-nav` + `.sub-tab` — visually a segmented control, same look as `.seg` |
| Detail modal (Programmatique/Google Ads) | see `modal.js` section above |
| Grids | `.formats-grid`, `.kpi-cards`, `.metrics-grid`, `.sticker-grid`, `.lever-grid`, `.bento` |

**No emoji in the UI.** Use the `ICON_INFO` / `ICON_WARN` / `ICON_OK` / `ICON_CROSS` / `ICON_DOC` / `ICON_MUSIC` inline-SVG constants at the top of `app.js` for status/notice icons, or a numbered badge (see `.sticker-icon`, `.m-icon`, `.lever-card-num`) where an item just needs an ordinal. `statusCell(status)` in `app.js` is the single place that renders the ❌/⚠️/✅ restriction-table icons from the `status` data field — add new status codes there, not inline in a render function.

**Golden rule: reuse existing classes.** Any new section must be visually indistinguishable from existing ones. Do not create new CSS classes for one-off styles.

## Adding content

- **New platform**: Add a key to `P`, add entry to `GLOBAL_PAGES` if needed, register in `renderGlobal()`.
- **New programmatic channel**: Add to `PROG_LEVIERS`.
- **New Google Ads campaign**: Add to `GADS_CAMPAGNES`.
- **New global section**: Add page ID to `GLOBAL_PAGES`, add render function, call from `renderGlobal()`, add to `buildSearchIdx()`.

## Definition of done

Every new or modified section must:

1. Work responsively at 375 px, 768 px, and 1440 px, with no horizontal scroll.
2. Be indexed by search (`buildSearchIdx()`).
3. Meet accessibility: semantic heading hierarchy, `alt` text, `aria-label` on icon-only buttons, keyboard operability with visible focus, WCAG AA contrast, no element focusable while visually hidden (e.g. a collapsed/zero-width input needs `tabindex="-1"` until shown).
4. Not push `index.html` over 250 KB.
5. Use no emoji in rendered UI — see the icon helpers above.

## Working conventions

- Commit messages: short, imperative, English, describing the user-visible change.
- Never change visual design, copy, or layout unless explicitly asked.
- For large tasks, propose a plan and wait for confirmation before executing.
- Explanations to the user can be in French; code, comments, and commit messages in English.
