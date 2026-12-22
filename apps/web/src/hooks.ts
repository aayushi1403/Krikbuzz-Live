import { useEffect, useState } from 'react';
import { api, errorText, socketUrl } from './api';
import type { Match } from './types';

export function useResource<T>(path: string | null, token: string | null, refresh: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    setError('');
    if (!path) { setData(null); setLoading(false); return; }
    setLoading(true);
    api<T>(path, token).then(value => { if (active) setData(value); })
      .catch(err => { if (active) setError(errorText(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, token, refresh]);
  return { data, error, loading };
}

export function useLiveMatch(id: string | null) {
  const [match, setMatch] = useState<Match | null>(null);
  const [connection, setConnection] = useState('Connecting');
  const [chatVersion, setChatVersion] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    setMatch(null);
    setError('');
    if (!id) return;
    let active = true;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const accept = (incoming: Match) => {
      if (active && incoming.id === id) {
        setMatch(current => !current || incoming.sequence >= current.sequence ? incoming : current);
      }
    };
    const sync = () => api<Match>('/matches/' + id).then(accept)
      .catch(err => { if (active) setError(errorText(err)); });
    const connect = () => {
      if (!active) return;
      setConnection(attempts ? 'Reconnecting' : 'Connecting');
      socket = new WebSocket(socketUrl(id));
      socket.onopen = () => {
        if (!active) return;
        attempts = 0; setConnection('Connected'); setError(''); void sync();
        setChatVersion(v => v + 1);
      };
      socket.onmessage = event => {
        try {
          const message = JSON.parse(String(event.data)) as { type: string; match?: Match };
          if (message.type === 'match' && message.match) accept(message.match);
          if (message.type === 'chat') setChatVersion(v => v + 1);
        } catch { void sync(); }
      };
      socket.onclose = () => {
        if (!active) return;
        setConnection('Reconnecting');
        retry = setTimeout(connect, Math.min(15000, 1000 * 2 ** attempts++));
      };
      socket.onerror = () => socket?.close();
    };
    void sync();
    connect();
    return () => { active = false; if (retry) clearTimeout(retry); socket?.close(); };
  }, [id]);
  return { match: match?.id === id ? match : null, connection, chatVersion, error };
}
