# Traffic Saathi 🚗🎙️

**A voice co-passenger for car drivers stuck in Indian traffic jams.**

Drivers in Bengaluru, Delhi, Mumbai and Pune lose 1–2 hours a day in jams. Today they pick up the phone to check the map, type "running late" on WhatsApp, and hunt for a song, all while driving. Traffic Saathi lets them do all of that **by speaking, in Hindi or English, without touching the phone.**

## What you can say

| Say (Hindi or English) | What Saathi does |
|---|---|
| "कितना जाम है?" / "How bad is the traffic?" | Tells you how long the jam is, your ETA and the extra delay, and when it will ease |
| "मम्मी को बता दो मैं लेट हूँ" / "Tell Boss I'm 20 minutes late" | Asks "Shall I send it?", and sends the message only after you say **"हाँ"** |
| "बहुत गुस्सा आ रहा है" / "I'm so frustrated" | Calms you with a few words and a guided 4-in, 6-out breathing exercise |
| "गाना बजाओ" / "Play something upbeat" / "गाना बंद करो" | Plays calm or upbeat music generated in the browser; it gets quieter while you talk |
| "कल कब निकलूं?" / "When should I leave tomorrow?" | Learns from your weekly trips and recommends the departure time that saves the most minutes |
| "मैं निकल गया" … "पहुँच गया" | Times a trip so the leave-time advice keeps learning |
| Anything else | Free-form chat through Claude, if `ANTHROPIC_API_KEY` is set |

**Hands-free mode** keeps listening after every reply. Saathi also listens automatically after asking a question, so "haan/nahi" works without a tap.

## Run it: one command, no keys

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone. Tap the orange mic (or press Space) and speak.

Every feature works with **no API keys**. Features that can use a key show a "key not set" badge and fall back:

| Optional key | Without it |
|---|---|
| `ANTHROPIC_API_KEY` | Built-in Hindi/English voice commands only |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | "Running late" messages go to the in-app outbox instead of SMS |
| *(live traffic)* | Uses a metro traffic model (morning and evening peaks) |

To add keys, copy `.env.example` to `.env`, fill it in, and run `docker compose up` again.

### Without Docker

```bash
npm install
npm start      # http://localhost:3000
npm test       # 26 tests: intents, leave-time learning, full voice flow
```

## How it works

```
 🎙️ Browser speech recognition (hi-IN / en-IN, free)
        │ text
        ▼
 server/intents.js   offline Hindi + Hinglish + English intent parser
        ▼
 server/brain.js     conversation engine (pending "haan?" questions, replies in your language)
   ├── traffic.js    jam length, ETA, delay, when it eases
   ├── messaging.js  outbox, or real SMS through Twilio
   ├── trips.js      learns the best leave time from your trips
   └── llm.js        optional Claude chat for everything else
        │ reply text + action (music / breathe)
        ▼
 🔊 Browser speech synthesis + Web Audio music
```

- **No build step:** Node 20 + Express, plain HTML/CSS/JS.
- **Data** is kept in a JSON file on a Docker volume (`saathi-data`).
- **Safety first:** the voice loop never asks the driver to look at or type on the screen.

## Project layout

```
server/   index.js (API), brain.js, intents.js, traffic.js, trips.js, messaging.js, llm.js, store.js
public/   index.html, style.css, app.js (voice loop), features.js (music, breathing, cards)
test/     node:test unit and end-to-end tests
```
