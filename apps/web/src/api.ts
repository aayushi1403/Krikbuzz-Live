const base = import.meta.env.VITE_API_URL ?? '';
export function socketUrl(id: string) {
  const url = new URL(base || window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = new URLSearchParams({ matchId: id }).toString();
  return url.toString();
}
export async function api<T>(path: string, token?: string | null, body?: unknown): Promise<T> {
  const response = await fetch(base + '/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Request failed');
  return data as T;
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong';
}
