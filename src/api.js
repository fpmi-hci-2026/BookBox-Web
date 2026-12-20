const apiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '') || '/v1';

export async function request(path, { method = 'GET', body, token, signal } = {}) {
  const headers = { Accept: 'application/json, application/problem+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${apiUrl}${path}`, { method, headers, signal, body: JSON.stringify(body) });
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw Object.assign(new Error(data?.title || 'Не удалось получить ответ сервера'), data, { status: response.status });
  }
  return data;
}

export function getBooks(filters, signal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== false) query.set(key, String(value));
  }
  return request(`/books?${query}`, { signal });
}

export function getGenres(signal) {
  return request('/genres', { signal });
}
