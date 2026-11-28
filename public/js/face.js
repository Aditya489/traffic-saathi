// Saathi's face: smiles when idle, glows green while listening,
// talks in coral while speaking, looks up while thinking.
import { onState, getState } from './voice.js';

const SVG = `
<svg viewBox="0 0 120 120" aria-hidden="true">
  <circle class="ring" cx="60" cy="60" r="54"/>
  <g class="eyes">
    <ellipse class="feat" cx="44" cy="52" rx="5.5" ry="7"/>
    <ellipse class="feat" cx="76" cy="52" rx="5.5" ry="7"/>
  </g>
  <circle class="cheek" cx="34" cy="68" r="7"/>
  <circle class="cheek" cx="86" cy="68" r="7"/>
  <path class="mouth" d="M44 72 Q60 86 76 72"/>
</svg>
<span class="halo"></span>`;

/** Creates a face element that follows the voice state. */
export function createFace({ tag = 'div', label = 'Saathi', follow = true } = {}) {
  const el = document.createElement(tag);
  el.className = 'face';
  el.innerHTML = SVG;
  el.setAttribute('aria-label', label);
  el.dataset.state = getState();
  if (follow) {
    const off = onState((s) => {
      if (!el.isConnected) { off(); return; }
      el.dataset.state = s;
    });
  }
  return el;
}
