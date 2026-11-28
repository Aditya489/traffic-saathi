# Traffic Saathi - notes for Claude Code

Hackathon Round 2 build (deadline 30 Nov 2026, 11:59 pm). Voice-first prototype for India.
The app follows the user's own design: 14 screens and the Activity 2 prompt (see README).

## Hard rules from the hackathon brief
- `docker compose up` must start the app with ONE command and show the main screen.
- The app must start and work with NO secret keys. Any feature that needs a key shows "key not set" and falls back.
- The main task is done by speaking. After setup, typing is never required (only optional).
- Keep the GitHub repo public. Push after each phase.

## Design rules
- Warm look: cream "chai and sunrise" while parked, warm night (plum-dark) while driving and after 7 pm. Marigold buttons, Baloo 2 font, Saathi's face in the ring.
- Every Saathi line is `{ r, d, e }`: Hinglish, Devanagari, English. Show the chosen script; speak `d` with the Hindi voice (or `e` if the reply language is English).
- Max two short sentences while driving. Never send or call without a clear "haan". Never ask a third time. Never nag.

## Stack
- Node 20 + Express (`server/`), plain HTML/CSS/JS front end (`public/`), no build step.
- Speech: browser Web Speech API (recognition + speechSynthesis), `hi-IN` and `en-IN`.
- Optional: `ANTHROPIC_API_KEY` (Claude for free chat and extra languages), Twilio keys (real SMS).
- Data: JSON file in `DATA_DIR` (Docker volume `saathi-data`).

## Commands
- `npm install` then `npm start` - run locally on http://localhost:3000
- `npm test` - unit and end-to-end tests
- `docker compose up --build` - what the judges run

## Testing tips
- Don't test against the user's running app on port 3000 (it resets their data). Run a second server:
  `PORT=3100 DATA_DIR=<scratch folder> node server/index.js`
- The browser pane has no microphone: test voice flows with a temporary page that fakes
  `SpeechRecognition` and `speechSynthesis` (never commit it).
