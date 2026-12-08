const apiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '') || '/v1';

async function get(path, signal) {
  const response = await fetch(`${apiUrl}${path}`, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Catalog API: HTTP ${response.status}`);
  return response.json();
}

export function getBooks(filters, signal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== false) query.set(key, String(value));
  }
  return get(`/books?${query}`, signal);
}

export function getGenres() {
  return get('/genres');
}
