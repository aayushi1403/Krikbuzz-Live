import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { api, errorText } from './api';
import type { Match } from './types';

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={ref} className="kb-dialog" onCancel={onClose} aria-labelledby="dialog-title">
    <div className="dialog-heading">
      <h2 id="dialog-title">{title}</h2>
      <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20} /></button>
    </div>
    {children}
  </dialog>;
}
export function AuthDialog({ onClose, onToken }: { onClose: () => void; onToken: (token: string) => void }) {
  const [signup, setSignup] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const result = await api<{ token: string }>('/auth/' + (signup ? 'signup' : 'login'), null, {
        email: form.get('email'), password: form.get('password'),
        ...(signup ? { displayName: form.get('displayName') } : {}),
      });
      onToken(result.token);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <Dialog title={signup ? 'Create your account' : 'Sign in'} onClose={onClose}>
    <p className="muted">Join the match conversation and make predictions.</p>
    <form className="form-stack" onSubmit={submit}>
      {signup && <label>Fan name<input className="kb-input" name="displayName" required minLength={2} maxLength={40} autoComplete="nickname" /></label>}
      <label>Email<input className="kb-input" name="email" type="email" required autoComplete="email" /></label>
      <label>Password<span className="password-field">
        <input className="kb-input" name="password" type={visible ? 'text' : 'password'} required minLength={8} maxLength={128} autoComplete={signup ? 'new-password' : 'current-password'} />
        <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </span></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="kb-button kb-button--primary" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
    </form>
    <p className="dialog-switch">{signup ? 'Already a member?' : 'New to Krikbuzz Live?'}{' '}
      <button className="text-button" onClick={() => { setSignup(!signup); setError(''); }}>{signup ? 'Sign in' : 'Create account'}</button>
    </p>
  </Dialog>;
}
export function CreateMatchDialog({ token, onClose, onCreated }: { token: string; onClose: () => void; onCreated: (match: Match) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const team = (n: number) => ({ name: String(form.get('team' + n)),
      players: String(form.get('players' + n)).split('\n').map(s => s.trim()).filter(Boolean) });
    setBusy(true); setError('');
    try {
      const match = await api<Match>('/admin/matches', token, { title: form.get('title'), teams: [team(1), team(2)] });
      onCreated(match);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <Dialog title="Create simulated match" onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      <label>Match title<input className="kb-input" name="title" required minLength={3} maxLength={100} /></label>
      {[1, 2].map(n => <div className="form-stack" key={n}>
        <label>Team {n}<input className="kb-input" name={'team' + n} required minLength={2} maxLength={60} /></label>
        <label>Team {n} players, one per line<textarea className="kb-input" name={'players' + n} required rows={4} /></label>
      </div>)}
      <p className="muted">Enter 11 players per team in batting order.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="kb-button kb-button--primary" disabled={busy}>{busy ? 'Creating…' : 'Create match'}</button>
    </form>
  </Dialog>;
}
