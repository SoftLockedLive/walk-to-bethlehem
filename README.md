# Walk to Bethlehem

90 miles in 24 days (Dec 1–24): read a chapter of Luke, then walk with it. Static PWA, no backend;
progress lives in the browser's localStorage (key `walk-to-bethlehem`), with Back up / Restore in the footer.

- `site/logic.js` – dates, mileage math, Luke links, Journey Mode plans (no DOM)
- `site/app.js` – the page, drawn as one survey map: title block, scale bar (progress), key (stats), the road
  with every day as a stop (today opens in place), day sheet, milestone stamps, the arrival
- `site/journey.js` – Journey Mode: terrain legs, treadmill inclines or outdoor pace cues, timer, GPS, wake lock
- `node scripts/check.mjs [--links]` – logic tests; `--links` also checks all 25 Gospel Library links
- `scripts/deploy.sh` – runs the checks, publishes to https://bethlehem.softlockedlive.com

Preview any date without touching saved data: `?today=2026-12-25`.
Bump `CACHE` in `site/sw.js` when the file list changes.
The look is a north-up survey sheet (Overpass, self-hosted, OFL); scrolling down is walking south.
The page follows the phone's light/dark setting (CSS only, no toggle). `site/og.png` is the 1200×630 link preview.
Service worker also registers on `localhost`, so offline can be tested locally.
