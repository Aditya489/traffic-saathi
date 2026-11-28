async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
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
