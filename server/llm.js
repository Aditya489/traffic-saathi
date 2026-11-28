// Optional free-form conversation through Claude, for anything the built-in
// voice commands don't cover. Only used when ANTHROPIC_API_KEY is set; without
// it the app answers with its built-in help and says the key is not set.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

const SYSTEM = `You are Traffic Saathi, a warm, calm voice co-passenger for a car driver stuck in Indian city traffic.
Your reply is read aloud by text-to-speech while they drive, so:
- Keep it to at most two short sentences. No lists, markdown or emoji.
- Reply in the driver's language: Hindi in Devanagari script if they spoke Hindi or Hinglish, otherwise simple Indian English.
- Never ask the driver to look at, tap or type on the phone.
- You can mention the built-in voice skills when useful: jam status, telling a saved contact they are late, music, a calming breathing exercise, and the best time to leave tomorrow.
- If asked something unsafe or far from driving, answer briefly and kindly bring attention back to the road.`;

let client = null;

export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

/**
 * @param {{role: 'user'|'assistant', content: string}[]} history recent turns
 * @param {string} text what the driver just said
 * @param {string} context one line about the current route, for grounding
 * @returns {Promise<string|null>} spoken reply, or null if Claude could not answer
 */
export async function chat(history, text, context) {
  if (!claudeConfigured()) return null;
  client ??= new Anthropic({ timeout: 20000, maxRetries: 1 });
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: SYSTEM,
      messages: [
        ...history.slice(-8),
        { role: 'user', content: text },
        { role: 'system', content: `Live context (not said by the driver): ${context}` },
      ],
    });
    if (response.stop_reason === 'refusal') return null;
    const reply = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .trim();
    return reply || null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) console.error('[claude] API key was rejected');
    else if (err instanceof Anthropic.RateLimitError) console.error('[claude] rate limited');
    else if (err instanceof Anthropic.APIError) console.error(`[claude] API error ${err.status}: ${err.message}`);
    else console.error('[claude]', err.message);
    return null;
  }
}
