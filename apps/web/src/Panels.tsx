import { useState, type FormEvent } from 'react';
import { ArrowRight, Send, Sparkles, Trophy } from 'lucide-react';
import { api, errorText } from './api';
import { useResource } from './hooks';
import { Ball, eventDescription } from './Scoreboard';
import type { ChatMessage, Delivery, Match, Prediction, Question, Ranking, User } from './types';

type Props = { match: Match; token: string | null; user: User | null; refresh: number; signIn: () => void };
function Notice({ error, loading, empty }: { error: string; loading: boolean; empty?: string | undefined }) {
  if (error) return <p className="error" role="alert">{error}</p>;
  if (loading) return <p className="muted" role="status">Loading…</p>;
  return empty ? <p className="empty-state">{empty}</p> : null;
}
export function Commentary({ match, token, signIn }: Pick<Props, 'match' | 'token' | 'signIn'>) {
  const resource = useResource<Delivery[]>('/matches/' + match.id + '/deliveries', null, match.sequence);
  const [all, setAll] = useState(false);
  const [brief, setBrief] = useState('');
  const [briefError, setBriefError] = useState('');
  const [briefBusy, setBriefBusy] = useState(false);
  async function generateBrief() {
    if (!token) { signIn(); return; }
    setBriefBusy(true); setBriefError('');
    try {
      const result = await api<{ commentary: string }>('/matches/' + match.id + '/commentary', token, {});
      setBrief(result.commentary);
    } catch (err) { setBriefError(errorText(err)); }
    finally { setBriefBusy(false); }
  }
  const rows = resource.data ?? [];
  return <section className="panel commentary-panel">
    <div className="panel-heading"><div><span className="eyebrow">Match coverage</span><h2>Ball-by-ball</h2></div>
      <span className="subtle-label">Latest first</span></div>
    <Notice error={resource.error} loading={resource.loading && !resource.data} empty={!rows.length ? 'Deliveries will appear when the simulation starts.' : undefined} />
    <div className="brief-control">
      <button className="text-button" disabled={briefBusy} onClick={() => void generateBrief()}><Sparkles size={16} /> {briefBusy ? 'Generating brief…' : 'Generate AI match brief'}</button>
      {brief && <p className="brief-text">{brief}</p>}
      {briefError && <p className="error" role="alert">{briefError}</p>}
    </div>
    <div className="delivery-list">{(all ? rows : rows.slice(0, 8)).map(row => <div className="delivery" key={row.sequence}>
      <div className="delivery-over"><strong>{String(row.over_number).padStart(2, '0')}</strong><span>Over</span></div>
      <Ball event={row.event} />
      <div><strong>{eventDescription(row.event)}</strong><span>Innings {row.innings} · {row.event.extra ? 'Extra delivery' : 'Legal delivery'}</span></div>
    </div>)}</div>
    {rows.length > 8 && <button className="text-button more-button" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show more deliveries'} <ArrowRight size={15} /></button>}
  </section>;
}
export function Predictions({ match, token, refresh, signIn, compact = false }: Props & { compact?: boolean }) {
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/matches/' + match.id + '/predictions';
  const resource = useResource<Prediction[]>(token ? path : null, token, refresh + version);
  const over = Math.floor(match.state.balls / 6) + 2;
  const current = resource.data?.find(p => p.innings === match.state.innings && p.over_number === over);
  const open = match.status === 'running' && over <= 20;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token || !selected) return;
    setBusy(true); setError('');
    try {
      await api(path, token, { bucket: selected, innings: match.state.innings, over });
      setSelected(''); setVersion(v => v + 1);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <section className="panel prediction-panel">
    <div className="panel-heading"><div><span className="eyebrow">Fan challenge</span><h2>Over prediction</h2></div></div>
    <p className="muted">{open ? 'Predict runs in over ' + over + ' of innings ' + match.state.innings + '.' : 'Predictions open when an upcoming over is available.'}</p>
    <form onSubmit={submit}>
      <fieldset className="bucket-group" disabled={!open || !!current || busy}>
        <legend className="sr-only">Run bucket</legend>
        {[['low', '0–5'], ['medium', '6–9'], ['high', '10+']].map(([value, label]) =>
          <label className={'bucket ' + ((current?.bucket ?? selected) === value ? 'bucket--selected' : '')} key={value}>
            <input type="radio" name="bucket" value={value} checked={(current?.bucket ?? selected) === value} onChange={() => setSelected(value!)} />
            <span>{label}</span>
          </label>)}
      </fieldset>
      {current ? <p className="success">Prediction submitted · locked</p> : !token ?
        <button type="button" className="kb-button kb-button--primary full" onClick={signIn}>Sign in to predict</button> :
        <button className="kb-button kb-button--primary full" disabled={!open || !selected || busy}>{busy ? 'Submitting…' : 'Submit prediction'}</button>}
    </form>
    {(error || resource.error) && <p className="error" role="alert">{error || resource.error}</p>}
    {!compact && token && <div className="prediction-history"><h3>Your predictions</h3>
      <Notice error={resource.error} loading={resource.loading && !resource.data} empty={!resource.data?.length ? 'No predictions submitted yet.' : undefined} />
      {resource.data?.map(p => <div className="history-row" key={p.id}><span>Innings {p.innings} · Over {p.over_number}</span>
        <strong>{p.status === 'scored' ? p.actual_runs + ' runs · ' + p.points + ' pts' : p.status}</strong></div>)}
    </div>}
  </section>;
}
export function Leaderboard({ match, user, refresh, compact = false }: Props & { compact?: boolean }) {
  const resource = useResource<Ranking[]>('/matches/' + match.id + '/leaderboard', null, refresh);
  const rows = resource.data ?? [];
  return <section className="panel leaderboard-panel">
    <div className="panel-heading"><div><span className="eyebrow">Fan standings</span><h2>Leaderboard</h2></div><Trophy size={20} className="panel-icon" /></div>
    <Notice error={resource.error} loading={resource.loading && !resource.data} empty={!rows.length ? 'Rankings appear after fans make predictions.' : undefined} />
    <div className="table-wrap"><table><thead><tr><th>Rank</th><th>Fan</th>{!compact && <><th>Correct</th><th>Total</th></>}<th>Points</th></tr></thead>
      <tbody>{(compact ? rows.slice(0, 5) : rows).map((row, i) => <tr className={row.id === user?.id ? 'current-user' : ''} key={row.id}>
        <td className="kb-number">{i + 1}</td><td>{row.display_name}{row.id === user?.id && ' (you)'}</td>
        {!compact && <><td>{row.correct}</td><td>{row.total}</td></>}<td><strong>{row.points}</strong></td>
      </tr>)}</tbody></table></div>
  </section>;
}
export function Chat({ match, token, signIn, refresh }: Props) {
  const [version, setVersion] = useState(0);
  const resource = useResource<ChatMessage[]>('/matches/' + match.id + '/chat', null, refresh + version);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token || !message.trim()) return;
    setBusy(true); setError('');
    try {
      await api('/matches/' + match.id + '/chat', token, { message });
      setMessage(''); setVersion(v => v + 1);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <section className="panel wide-panel"><div className="panel-heading"><div><span className="eyebrow">Match community</span><h2>Fan chat</h2></div></div>
    <Notice error={resource.error} loading={resource.loading && !resource.data} empty={!resource.data?.length ? 'No messages yet. Start the conversation.' : undefined} />
    <div className="chat-list" aria-live="polite">{resource.data?.map(row => <div className="chat-row" key={row.id}>
      <strong>{row.display_name}</strong><time dateTime={row.created_at}>{new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
      <p>{row.message}</p></div>)}</div>
    {token ? <form className="inline-form" onSubmit={submit}><label className="sr-only" htmlFor="chat-message">Message</label>
      <input id="chat-message" className="kb-input" value={message} maxLength={280} onChange={e => setMessage(e.target.value)} placeholder="Write a message" required />
      <button className="kb-button kb-button--primary" disabled={busy || !message.trim()}><Send size={16} /> Send</button></form> :
      <button className="kb-button kb-button--primary" onClick={signIn}>Sign in to chat</button>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
export function AskMatch({ match, token, signIn }: Props) {
  const resource = useResource<Question[]>(token ? '/matches/' + match.id + '/questions' : null, token, 0);
  const [answers, setAnswers] = useState<Question[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token || question.trim().length < 3) return;
    setBusy(true); setError('');
    try {
      const answer = await api<Question>('/matches/' + match.id + '/questions', token, { question });
      setAnswers(a => [...a, answer]); setQuestion('');
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <section className="panel wide-panel"><div className="panel-heading"><div><span className="eyebrow">Match analysis</span><h2>Ask the Match</h2></div><Sparkles size={20} className="panel-icon" /></div>
    <p className="muted">Ask a question grounded in the stored match data.</p>
    <div className="questions">{[...(resource.data ?? []), ...answers].map((row, i) => <div className="qa" key={i}>
      <strong>{row.question}</strong><p>{row.answer}</p></div>)}</div>
    {resource.error && <p className="error">{resource.error}</p>}
    <div className="suggestions">{['Summarise the latest play', 'What is the current run rate?'].map(q =>
      <button className="kb-button" key={q} onClick={() => setQuestion(q)}>{q}</button>)}</div>
    {token ? <form className="inline-form" onSubmit={submit}><label className="sr-only" htmlFor="question">Question</label>
      <input id="question" className="kb-input" value={question} onChange={e => setQuestion(e.target.value)} maxLength={500} placeholder="Ask about this match" required minLength={3} />
      <button className="kb-button kb-button--primary" disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</button></form> :
      <button className="kb-button kb-button--primary" onClick={signIn}>Sign in to ask</button>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
