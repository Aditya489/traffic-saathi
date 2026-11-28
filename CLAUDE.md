# Traffic Saathi - notes for Claude Code

Hackathon Round 2 build (deadline 30 Nov 2026, 11:59 pm). Voice-first prototype for India.

## Hard rules from the hackathon brief
- `docker compose up` must start the app with ONE command and show the main screen.
- The app must start and work with NO secret keys. Any feature that needs a key shows "key not set" and falls back.
- The main task is done by speaking. Typing is only a fallback.
- Keep the GitHub repo public. Push after each phase.

## Stack
- Node 20 + Express (`server/`), plain HTML/CSS/JS front end (`public/`), no build step.
- Speech: browser Web Speech API (recognition + speechSynthesis), `hi-IN` and `en-IN`.
- Optional: `ANTHROPIC_API_KEY` (free-form chat via Claude), Twilio keys (real SMS).
- Data: JSON file in `DATA_DIR` (Docker volume `saathi-data`).

## Commands
- `npm install` then `npm start` - run locally on http://localhost:3000
- `npm test` - unit tests for the intent parser and leave-time logic
- `docker compose up --build` - what the judges run
