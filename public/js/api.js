// A random id for this browser, so on a shared live link every visitor gets
// their own setup and trips. Not personal: it's only a random string.
function visitorId() {
  const make = () => (crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  try {
    let id = localStorage.getItem('saathi.visitor');
    if (!id) { id = make(); localStorage.setItem('saathi.visitor', id); }
    return id;
  } catch {
    visitorId.fallback ??= make(); // storage blocked: one id for this page visit
    return visitorId.fallback;
  }
}

async function call(method, url, body) {
  const headers = { 'X-Saathi-User': visitorId() };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

export const api = {
  get: (url) => call('GET', url),
  put: (url, body) => call('PUT', url, body),
  post: (url, body) => call('POST', url, body || {}),
  /** Turn a spoken answer into a value: parse('languages', 'Hindi aur English') -> ['hi','en'] */
  parse: async (kind, text, slot) => (await call('POST', '/api/setup/parse', { kind, text, slot })).value,
};
