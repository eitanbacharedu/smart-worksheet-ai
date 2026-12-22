# Smart Worksheet AI 3.1

Chrome Extension (Manifest V3) for analyzing educational worksheets, checking answers, and filling supported fields after user approval.

## Install locally
1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository folder (the folder containing `manifest.json`).

## Configure
Open the extension settings and enter your own Groq API key. API keys must never be committed to this repository.

## Project layout
- `manifest.json` — Manifest V3 configuration.
- `background.js` — service worker and request orchestration.
- `content.js`, `fields.js` — worksheet page integration and field detection.
- `lib/` — Groq client, analysis, verification, math, and table solver.
- `tests/` — unit and browser-simulation tests.

## Tests
```bash
node --test tests/unit.test.mjs
python3 tests/e2e.py
```

The browser simulation requires the matching Playwright Chromium browser to be installed. A passing unit suite does not establish live Groq, OCR, or real-site compatibility; validate those separately.

## Release archive
`Smart_Worksheet_AI_3.1.zip` is retained as the original uploaded release archive.
