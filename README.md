# Smart Worksheet AI — 3.1

This repository currently contains the release archive `Smart_Worksheet_AI_3.1.zip`.
The archive has been inspected and its project root is `Smart_Worksheet_AI_3.0/` (the folder name is stale; the extension manifest correctly reports version `3.1.0`).

## Extract the source tree

Run from the repository root:

```bash
unzip -o Smart_Worksheet_AI_3.1.zip
cp -R Smart_Worksheet_AI_3.0/. .
```

The resulting source layout is:

- `manifest.json`, `background.js`, `content.js`, `fields.js`
- `popup.html`, `popup.js`
- `lib/` — Groq client, analysis/verifier, exact math, and table solver
- `tests/` — unit and browser-simulation tests

## Validation performed on the uploaded archive

- `node --test tests/unit.test.mjs`: **15/15 passed**.
- `python3 tests/e2e.py`: **not runnable in this environment** because Playwright's Chromium executable is not installed. This is an environment limitation, not a failing assertion.
- No live Groq request, real Chrome extension load, real OCR/image recognition, Moodle, or LiveWorksheets end-to-end test was performed.

## Integration notes

- The archive already includes Manifest V3 and version 3.1.0.
- It uses Groq's OpenAI-compatible chat-completions endpoint; users supply their own API key in the extension settings. Do not commit API keys.
- The source folder name should be renamed from `Smart_Worksheet_AI_3.0` to `Smart_Worksheet_AI_3.1` when packaging a clean release.
- The extension currently declares a content script for all HTTP(S) pages and gates the UI at runtime by a built-in allowlist plus user-added sites. Review this behavior before publishing broadly.
- Image capture is limited to three visible-page captures. The archive itself documents that OCR accuracy and actual supported-site behavior remain unverified.
- The test report's Chromium result is a mocked browser/Groq run, not proof of a real browser installation or a live Groq integration.

## Local tests

```bash
cd tests && npm test
python3 tests/e2e.py
```

For the browser simulation, install the Playwright browser matching the installed Playwright version first.
