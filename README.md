# YatraSwasthya (prototype adaptation)

Vanilla-JS PWA for travel health planning (Home, Trips, Centres, Alerts, Me) with an added grounded Personal Health Brief, manual/curated climate-air context, and a prototype evaluation screen. This is a prototype and not medical advice.

## What was added

- **Personal Health Brief** (`Trips` -> open a trip -> **Health brief**): browser-only optional inputs (conditions, allergies, medicines, age group, pregnancy, food/stay style) plus manual/curated climate-air inputs. Generates a grounded brief using only this app's destination data.
- **Node backend** (`server.js`): serves the static app and `POST /api/brief`.
  - Provider-switchable by env (starts with Anthropic).
  - Request validation, 20 KB request limit, simple IP rate limit, timeout, JSON extraction/validation.
  - No server-side logging or storage of health details.
  - If AI is unavailable, not configured, or returns invalid output, the client falls back to the rule-based brief and states that clearly.
- **Climate/air exposure layer** (`climate.js`): manual or curated dated/sourced snapshot, plus an optional one-tap **live snapshot** (`climate-live.js`, Open-Meteo weather + CAMS air quality). Live values are explicitly labelled modelled/non-official, remain editable, and are never written into the curated file. CPCB AQI categories are used for Indian destinations; an external scale (e.g. US AQI) is respected instead of being relabelled as CPCB. Includes a transparent, illustrative (not clinically validated) rule-based vulnerability score with points breakdown and emergency override behavior.
- **Travel documents** (`docs.js`, `Me` -> **Travel documents**): browser-only reading of a passport image/PDF, vaccination certificate or prescription. PDFs are read with pdf.js and images with Tesseract.js, both loaded from a CDN only when used; the file itself is never uploaded or stored. Extracted name, date of birth, vaccine names/dates, possible conditions and medicine names are shown as suggestions with per-item confirmation. Passport/ID numbers are deliberately never read or saved.
- **Official source watch** (`Alerts` -> **Check WHO now**): downloads the latest WHO Disease Outbreak News items through the Node backend and keeps them as **context only**. They do not change any rule or verified alert, are clearly marked "auto-fetched, not app-verified", and are passed to the AI brief only with that label and a date.
- **Evaluate (prototype)** (`Me` -> **Evaluate (prototype)**): 14 predefined profiles (including doctor-needed, climate, and emergency-override cases). Runs rule-based and AI outputs side by side per profile with manual-only scoring, summaries, and JSON/CSV export. Scores start empty and are never pre-filled or estimated.
- **Ask and journal** (`Me` -> **Ask and journal**): a browser-only helper with three parts. **Ask** searches the vaccine guide, curated alerts, destination risk cards and verified centres already stored in the app and shows dated source chips; it does not generate text and never guesses beyond its stored sources. Optional **voice input** uses the browser's own speech recognition where available. **Health journal** keeps dated per-trip notes and flags red-flag symptoms with "seek care" wording, not a diagnosis. **Visit summary** builds a printable/copyable summary from app data plus the user's own entries.
- **Next actions and follow-up:** the trip Overview shows the nearest undone dated checklist items with overdue "do now" wording; the calendar export (`.ics`) includes deadlines, timeline steps and a 3-week post-return fever watch; after the return date the Overview shows an "After your return" card with the same advice and a link to the journal.
- **Concept note** (`CONCEPT_NOTE.md`): grounded description and placeholder-only pilot results mapped to exported evaluation figures.
- **Service worker** (`sw.js`): cache bumped to `ys-v16`, new modules precached, and `/api/` requests are never cached (network-only).

## Run locally

Requirements: Node.js 18+ (tested with Node 24).

```bash
cd YatraSwasthya/YatraSwasthya
npm install
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
# edit .env with your provider/model/key
npm start
```

Open: http://localhost:3000

Notes:
- Without `AI_API_KEY` (or with an unavailable/invalid provider response), **Generate personal health brief** will fall back to the rule-based brief and display the fallback state.
- The app still works as a static PWA for existing features; the AI endpoint requires the Node server.

## Environment variables

Defined in `.env` (see `.env.example`):

- `AI_PROVIDER` - provider id (default: `anthropic`)
- `AI_API_KEY` - provider API key (required for AI generation)
- `AI_MODEL` - model name/id (default example: `claude-3-5-haiku-latest`)
- `PORT` - server port (default: `3000`)

`.env` is gitignored. Do not commit secrets.

## Deploy

Deploy to any Node host that can run `node server.js` and serve HTTP:

1. Set `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, and `PORT` as host environment variables.
2. Start command: `npm start` (or `node server.js`).
3. Ensure the process can read the static files in this folder.

Because this is a static frontend served by the same Node process, no separate frontend build is required.

## Personal Health Brief behavior and safety

- Grounding: server/client prompt context is built only from app destination data (`assess`, packs, curated, alerts/rules) for the selected trip. The model must not invent outbreaks, doses, drug interactions, or country rules.
- Structured output: API response is validated as JSON before rendering; content is rendered with existing `esc()` escaping.
- No medical dosing/changes: never advises doses or starting/stopping/changing medicine.
- Doctor-needed cases: pregnancy, immunosuppression, multiple interacting medicines, or serious chronic conditions trigger a clear "This needs a doctor. Do not rely on this brief." state.
- Climate/air: manual AQI/PM2.5, temperature/humidity or heat category, and optional small curated dated/sourced snapshot. Unavailable data is shown as "not available" with existing rule-based advice.
- Vulnerability score: transparent rule-based points breakdown (age group, asthma/COPD, smoking, outdoor hours/day, AQI, heat; age/AQI counted once; no PM2.5 double-count with AQI). Labeled illustrative and not clinically validated. Symptom severity is separate from score.
- Emergency override: severe breathlessness, difficulty speaking, blue lips, confusion, collapse, severe chest pain, or heat symptoms with confusion/collapse show urgent "seek emergency care now" and skip the AI brief.
- Privacy: health details stay in the browser (local storage/session storage patterns used by the app). "Clear my details" removes entered personal details for the trip. The server does not log or store health details.

## Demo checklist (short)

1. **Existing app intact:** open Home/Trips/Centres/Alerts/Me; create/open a trip and confirm existing subviews (Overview, Rules, Vaccines, Risks, Plan, Summary, Kit) still work.
2. **Personal Health Brief:** open a trip -> **Health brief**, enter optional personal/climate details, click **Show rule-based brief** (works without AI), then **Generate personal health brief** (uses AI when configured; otherwise shows fallback state). Use **Clear my details** to remove browser-stored inputs for that trip.
3. **Climate/air:** provide manual AQI/temp/heat/outdoor hours (and symptoms) and confirm "as of"/source/scale labeling, CPCB category for Indian destinations, "not available" behavior when empty, points breakdown, and emergency override skipping AI. Then try **Fetch current weather and air**: confirm the Open-Meteo values are labelled modelled/non-official with a date, are editable, and do not claim to be CPCB. Turn off networking and confirm the app keeps manual values and reports that live values were unavailable.
4. **Travel documents:** Me -> **Travel documents**, upload a text-based vaccination-certificate PDF and a passport photo. Confirm extracted name/DOB/vaccine names are shown as best-effort suggestions, date of birth is not applied until you tap, and selected vaccines only enter the trip record after you confirm. Confirm passport/ID numbers are never shown or saved, and that the certificate check lists what to verify by eye (name, date, batch, signature, stamp).
5. **WHO context:** with the Node server running, Alerts -> **Check WHO now**. Confirm items appear with WHO links/dates and the "context only, not app-verified" label, that curated alerts are unchanged, and that the brief mentions any WHO item only with the auto-fetched label. On static hosting, confirm the app says the feature needs the Node server.
6. **Ask, journal and summary:** Me -> **Ask and journal**. Search "yellow fever", "malaria" and a city; confirm answers are excerpts with source chips and that an unknown word shows "No stored answer found" rather than invented text. Add a journal entry with "Fever" ticked and confirm the seek-care message appears. Create a visit summary and check it contains only entered data and app values.
7. **Next actions and follow-up:** a trip with a past ideal date shows "Do now" in the Overview; **Add to calendar** downloads an `.ics` file that opens in a calendar app; a trip whose return date has passed shows the "After your return" card.
8. **Evaluate:** Me -> **Evaluate (prototype)**, run rule-based/AI per profile, enter manual scores only (start empty), review summaries, and export JSON/CSV.
9. **API/SW behavior:** with the server running, `/api/brief` returns grounded JSON or a fallback error, `/api/official-sources` returns WHO context items (or a clear error), the cache file is not served, and the service worker does not cache `/api/`.

## Known limitations

- Dated snapshot: destination rules/packs/alerts and curated climate entries are based on app data snapshots (for example `CURATED.checkedOn` and curated "as of" dates), not live feeds.
- Not medical advice: outputs are general travel-health information and do not replace a qualified travel-medicine doctor or pharmacist.
- Model output not clinically reviewed: AI text is validated for structure and grounded-context intent but is not clinically reviewed.
- Climate/air: the curated/manual snapshot remains the baseline. The optional live snapshot comes from Open-Meteo (weather forecast) and CAMS/Open-Meteo air quality, which are **modelled, non-official** sources, not CPCB/IMD readings; values are approximate for a place name, labelled with source and date, editable, and unavailable data stays "not available". The US AQI scale is never relabelled as CPCB.
- Document reading is best effort: PDF text extraction is reliable for text-based PDFs; image OCR (Tesseract.js) and vaccine/date matching can misread names and dates. Every suggestion must be confirmed by the user. Scanned/image-only PDFs are not OCR'd (upload a photo instead). The reading libraries load from a CDN, so first use needs a connection; without it the app asks you to enter details manually.
- WHO context: items are downloaded from WHO's public Disease Outbreak News API by the Node backend, cached for 6 hours, and shown as context only. They are not app-verified, are not curated alerts, do not change any rule, and the endpoint is unavailable on static-only hosting (Netlify).
- Prototype evaluation: Evaluate profiles are predefined examples and scoring is manual; exported figures should only reflect manually entered scores.
- Offline ask is retrieval, not a chatbot: it only matches words against the dated vaccine guide, curated alerts, destination risks and centre list already in the app. It cannot answer questions outside those sources, and it shows "No stored answer found" instead of guessing. Voice input depends on the browser and needs a network connection in most browsers.
- Health journal is a personal log: red-flag messages prompt the user to seek care; they are not a diagnosis, triage score or treatment plan. The app stores the journal in browser storage on that device.
- Community and medication features are deliberately absent: the app shows no "other travellers" percentages or community statistics because it has no real user data, and it does not set medicine doses or reminders because that needs a prescriber.
- Browser-only health details: details persist in browser storage for convenience until cleared; use shared-device mode/clear features as appropriate.
- Coverage depends on included destination data and packs; uncovered items are reported as not verified.
