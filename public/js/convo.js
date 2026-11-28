// A small conversation runner: Saathi asks a question, listens, understands,
// confirms, and moves on. Two misses on the same question and it stops asking
// (the driver is never made to repeat a third time) - tapping still works.
import { speak, listen, stopSpeaking, stopListening, canListen } from './voice.js';
import { L, show, spoken, listenLang } from './i18n.js';
import { api } from './api.js';

export const LINES = {
  notHeard: L('Kuch sunai nahi diya. Ek baar phir boliye?', 'कुछ सुनाई नहीं दिया। एक बार फिर बोलिए?', "I didn't catch that. Could you say it again?"),
  unclear: L('Clear nahi hua. Phir se boliye?', 'क्लियर नहीं हुआ। फिर से बोलिए?', "That wasn't clear. Could you say it again?"),
  giveUp: L('Koi baat nahi. Neeche tap karke chun lo, ya mujhe tap karke phir bolo.', 'कोई बात नहीं। नीचे टैप करके चुन लो, या मुझे टैप करके फिर बोलो।', 'No problem. Tap below to choose, or tap me to try again.'),
  speakNow: L('🎙️ Boliye…', '🎙️ बोलिए…', '🎙️ Speak now…'),
  tapMe: L('Bolne ke liye mujhe tap karo', 'बोलने के लिए मुझे टैप करो', 'Tap me to talk'),
  micBlocked: L('Mic allowed nahi hai. Address bar mein 🔒 se allow karo. Tab tak tap karke bhar sakte ho.', 'माइक की अनुमति नहीं है। एड्रेस बार में 🔒 से अनुमति दो। तब तक टैप करके भर सकते हो।', 'The microphone is blocked. Allow it from the 🔒 in the address bar. You can tap to fill this in meanwhile.'),
};

export class Convo {
  /** bar: { said(text), heard(text), micBlocked() } */
  constructor(bar) {
    this.bar = bar;
    this.token = 0;
    this.running = false;
  }

  cancel() {
    this.token++;
    this.running = false;
    stopSpeaking();
    stopListening();
  }

  async say(line, my) {
    if (my !== this.token) return;
    this.bar.said(show(line));
    this.bar.heard('');
    const { text, lang } = spoken(line);
    await speak(text, lang);
  }

  async hear(my) {
    if (my !== this.token || !canListen) return null; // no speech recognition: never loop on it
    try {
      // Browsers may stop early on silence; keep listening for the full 8 seconds.
      const until = Date.now() + 8000;
      let h = null;
      this.bar.heard(show(LINES.speakNow));
      while (!h && my === this.token && Date.now() < until - 300) {
        h = await listen({ lang: listenLang(), silenceMs: Math.max(1000, until - Date.now()), onInterim: (t) => this.bar.heard(t) });
      }
      if (h && my === this.token) this.bar.heard(h.text);
      return my === this.token ? h : null;
    } catch (err) {
      if (err.message === 'mic-blocked') {
        this.bar.micBlocked();
        this.cancel();
      }
      return null;
    }
  }

  /**
   * Runs one screen's questions. Each question:
   *   { answered(): bool, ask(): line|null, handle(text): Promise<{ok, confirm?, retry?}> }
   * screen: { questions, doneLine(), onNext(), canNext() }
   */
  async run(screen) {
    this.cancel();
    const my = this.token;
    const alive = () => my === this.token;
    this.running = true;

    while (alive()) {
      const q = screen.questions.find((x) => !x.answered());

      if (!q) {
        // Everything on this screen is filled in: ask to move on (if the screen has a next step).
        const doneLine = screen.doneLine();
        if (!doneLine) break;
        await this.say(doneLine, my);
        if (!alive()) return;
        const h = await this.hear(my);
        if (!alive()) return;
        if (!h) { this.bar.said(show(LINES.tapMe)); break; }
        if ((await api.parse('yesno', h.text)) === 'yes' && screen.canNext()) {
          this.running = false;
          screen.onNext();
          return;
        }
        this.bar.said(show(LINES.tapMe));
        break;
      }

      const ask = q.ask();
      if (ask) await this.say(ask, my);
      let tries = 0;
      let done = false;
      while (alive() && tries < 2 && !done) {
        const h = await this.hear(my);
        if (!alive()) return;
        if (!h) {
          tries++;
          if (tries < 2) await this.say(LINES.notHeard, my);
          continue;
        }
        // "Aage" while a question is open moves on if the screen allows it.
        if (screen.canNext() && q.skippable !== false && (await api.parse('yesno', h.text)) === 'yes' && /aage|next|आगे/i.test(h.text)) {
          this.running = false;
          screen.onNext();
          return;
        }
        const r = await q.handle(h.text);
        if (!alive()) return;
        if (r.ok) {
          if (r.confirm) await this.say(r.confirm, my);
          done = true;
        } else {
          tries++;
          if (tries < 2) await this.say(r.retry || LINES.unclear, my);
        }
      }
      if (!done) {
        if (alive()) await this.say(LINES.giveUp, my);
        break;
      }
    }
    if (alive()) this.running = false;
  }
}
