# Traffic Saathi 🚗🎙️

**A voice co-passenger that keeps car drivers calm in Indian traffic jams.**

In India the friend in the passenger seat is the one who says *"jaane de yaar"* when the jam is bad. Most of us drive alone. Traffic Saathi is that friend. You **talk** to it, in Hinglish, Hindi or English, and never touch the phone while driving.

> After a one-time setup (done by voice too), everything is spoken. Typing is always optional.

**Try it live:** https://traffic-saathi.onrender.com (Chrome or Edge; free hosting, so the first visit after a quiet spell can take up to a minute to wake up). Each browser gets its own private data.

## Run it: one command, no keys

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

- On a laptop the app shows inside a phone frame; on a phone it fills the screen.
- To see everything quickly, tap **"Demo: sample setup se seedha shuru karo"** on the first screen, then use the **🧪 Demo** button (see [Trying it at a desk](#trying-it-at-a-desk)).

**No API keys are needed.** Hindi, English and Hinglish are understood by built-in rules. Optional keys only add extras and show **"key not set"** when missing:

| Optional key (`.env`) | What it adds | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude for free-form chat and Marathi / Tamil / other languages | Built-in Hindi, English and Hinglish |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Real SMS for "running late" updates | Messages are simulated and marked "Demo" |
| *(live traffic, maps)* | Real jam data and GPS | A metro traffic model and demo buttons |

Without Docker: `npm install` then `npm start`. Run the tests with `npm test` (57 tests).

## The voice flow

### One-time setup (while parked, by voice)
Saathi asks each question out loud; your answer fills the screen.
1. **Language:** "Hindi aur English" → "Jaise main bolun" → "Hinglish". Saathi then listens, speaks and writes the way you chose (Hinglish, Devanagari or English).
2. **Top 3 places:** "Ghatkopar West", "Powai", "Gym, Vidyavihar". For 14 days Saathi asks "Kahan chalein?" and learns your routine.
3. **Contacts by nickname:** "Mera naam Adi hai", "Boss ka naam Rahul Mehta", "Mummy", "bas".

### Every drive
| You say | Saathi says / does |
|---|---|
| *(press "Drive shuru karo")* | Weekday morning from home: **"Aaj weekday hai, office chal rahe hain? 9:40 tak pahunch jaoge."** Evening from the office: **"Office ka kaam ho gaya? Kahan chalein?"** |
| "Nahi, aaj Marol mein client meeting hai." | "Theek hai, Marol set kar diya." *(for today only; saved places never change)* |
| "Saathi, kitna time lagega?" | "Aage Ghatkopar–Powai Road pe lagbhag 12 minute ka jam hai, 1.5 km tak." *(never invents a cause)* |
| *(stuck in the jam for 3 minutes)* | Once per jam: **"Jam lag gaya? Kuch help chahiye?"** |
| "Saathi, phir jam! Ye auto wala cut maar gaya!" | "Haan yaar, kuch log aise hi chalate hain. Jaane do, aapne control rakha." *(empathises with the feeling, never the fight)* then "Aapka favourite Kishore Kumar laga doon? Ya bas gaane ka naam bolo." |
| "Haan, Pal Pal Dil Ke Paas laga do." / "agla gaana" / "pause" / "volume kam" | Plays from a 12-song sample library; the music dips whenever you or Saathi talk |
| "Saathi, Boss ko bol do bees minute late." | WhatsApp-style preview + **"Rahul ko ye bhejoon?"** Sent only after a clear **"haan"**: "Bhej diya." |
| "Nahi, Mummy ko." | Updates the preview and asks again |
| "Saathi, Mummy ko call karo." | "Mummy ko call karoon?" → simulated call |
| *(engine off for chai)* | Trip paused, clock running. Back in the car: **"Wapas aa gaye! Kaisa raha break?"** Break time is kept apart from jam time |
| *(driving away from the destination for 5 min)* | Once: **"Kya hua, hum wahan nahi ja rahe? Sab theek? Kuch ghar pe bhool gaye kya?"** |
| "Pahunch gaya." | **"Office pahunch gaye! Aaj ka safar 1 se 5?"** → "Teen. Thik-thak tha." |
| "Accident ho gaya." | Stops everything: **"Aap theek ho? 112 call karoon?"** Never dials by itself |

### Every week: "Is hafte"
Filter by place. A chart of jam minutes for each 15-minute leave time, Saathi moments, and advice read aloud: **"Office ke liye 8:15 ke baad nikle toh 3 baar meri zarurat padi. Kal 7:45 try karein?"** Saathi offers a reminder, and offers to save a place you keep visiting (*"Marol, 4 trips. Saved jagah bana doon? Teen ki limit hai."*).

## When things go wrong

| Situation | What Saathi does |
|---|---|
| Horns, radio, talk without "Saathi" | Ignored. It only wakes for "Saathi" (also "Sathi", "Arre Saathi"); low-confidence audio is dropped |
| Music playing while you talk | Music dips almost to silence while listening, and lower while Saathi speaks |
| Name or command variants | "Raahul", "bos", "msg kar do", "bees minute", "aadha ghanta" all work |
| Mixed languages mid-sentence | Understood without asking which language |
| Misheard once | "Clear nahi sunai diya, bahut shor hai. Kis ko late bata doon?" |
| Misheard twice | "Sorry, phir se clear nahi hua. Rahul ko ya Mummy ko?" with two big buttons |
| Still unclear | Never asks a third time. Keeps a ready-to-send card and offers it once at the next signal stop: "Signal pe ruke ho. Ab bhejoon?" The card goes when the car moves |
| Silence after a question | Cancels quietly after 8 seconds |
| Emergency | Full SOS screen; listens for a plain "haan" without the wake word; never calls on its own |

## Trying it at a desk

Judges can't sit in a real Mumbai jam, so the **🧪 Demo** drawer (on Home and in drive mode) stands in for GPS and the clock:

- **Day and time:** "Wed 8:20 AM · from home", "Wed 6:35 PM · from the office", "Sat 11 AM", or real time.
- **Simulate a jam:** shows the jam banner; the check-in comes after 15 seconds (3 minutes in real life).
- **Stop at signal / car moving**, **engine off (break) / back in car (+18 min)**, **heading away**, **arrived**.
- **2 weeks of sample data:** skips the 14-day learning period so the guesses and the weekly summary work immediately.
- **📡 Live GPS (on a phone):** uses the phone's real speed instead of buttons. Crawling under 10 km/h for about 3 minutes is a jam (Saathi checks in right away, and answers honestly that it doesn't know the jam's length); standing still for 8 seconds is a stop (a safe moment to offer a ready message); moving again clears it. Nothing fires until the car has really driven, so a laptop on a desk never triggers it. Needs https (Codespaces or a hosted link) and location permission.

What still needs the real app: telling a signal from a jam and detecting heading away or arrival need a maps service (Google Maps / Mappls) for the destination's location; detecting a break (engine off) needs the phone's Bluetooth and motion sensors in a native app. None of these need an AI key.

A quick script: tap the sample setup → 🧪 pick "Wed 8:20 AM" and "Simulate a jam" → **Drive shuru karo** → say "haan" → "Saathi, Boss ko bol do bees minute late" → "haan" → "Saathi, phir jam! ye auto wala cut maar gaya" → "Haan, Pal Pal Dil Ke Paas laga do" → 🧪 "Pahunch gaye" → "Teen" → Home → "Summary dekho" → 🔊 Sunao.

## How it works

```
🎙️ Browser speech recognition (hi-IN / en-IN, free, no key)
      │ text + confidence
      ▼
server/setupParse.js   spoken setup answers (languages, places, contacts)
server/drive.js        the drive conversation: destination guess, jam, venting,
                       late updates + mishearing ladder, calls, SOS, music,
                       breaks, heading away, arrival
server/weekly.js       weekly summary by place, leave-time advice, save-a-place
server/music.js        12-song sample library (titles only; demo tunes)
server/messaging.js    simulated messages, or real SMS with Twilio keys
server/llm.js          optional Claude for anything the rules don't cover
      │ a reply in 3 forms: Hinglish / Devanagari / English
      ▼
🔊 Browser speech synthesis (Hindi voice reads Devanagari) + on-screen captions
```

- **Every Saathi line exists three ways** (Hinglish, Devanagari, English). The screen shows the script you chose; the Hindi voice always reads Devanagari, because a Hindi voice reading "Aap kaise ho" sounds broken. Your own Devanagari speech is shown in English letters if you chose Hinglish.
- **No build step:** Node 20 + Express; plain HTML, CSS and JavaScript.
- **Data:** a JSON file on a Docker volume (`saathi-data`).

```
server/   index.js (API) · drive.js · setupParse.js · weekly.js · summary.js · music.js
          profile.js · store.js · intents.js · traffic.js · trips.js · messaging.js · llm.js
public/   index.html · css/app.css
          js/ main.js · setup.js · home.js · drive.js · end.js · weekly.js · demo.js
              voice.js · convo.js · face.js · music.js · i18n.js · translit.js · api.js
test/     node:test unit and end-to-end tests
```
