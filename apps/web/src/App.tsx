import { useEffect, useState } from 'react';
import { Activity, BarChart3, ClipboardList, LogIn, MessageCircle, Pause, Play, Plus, Sparkles, Target, Trophy, UserRound } from 'lucide-react';
import { api, errorText } from './api';
import { AuthDialog, CreateMatchDialog } from './Dialogs';
import { useLiveMatch, useResource } from './hooks';
import { AskMatch, Chat, Commentary, Leaderboard, Predictions } from './Panels';
import { Scoreboard } from './Scoreboard';
import { Scorecard } from './Scorecard';
import type { Match, User } from './types';

const tabs = [
  { id: 'commentary', label: 'Commentary', icon: Activity },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'predictions', label: 'Predictions', icon: Target },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'chat', label: 'Fan chat', icon: MessageCircle },
  { id: 'ask', label: 'Ask the Match', icon: Sparkles },
] as const;
type Tab = typeof tabs[number]['id'];
function currentTab(): Tab {
  return tabs.find(t => '#' + t.id === window.location.hash)?.id ?? 'commentary';
}
function Brand() {
  return <span className="brand"><span className="brand-mark" aria-hidden="true">
    <svg viewBox="0 0 32 32" fill="none"><path d="M8 11v15M15 11v15M22 11v15M6 8h10M17 8h9" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /></svg>
  </span><span>Krikbuzz <b>Live</b></span></span>;
}
export function App() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('kb-token'));
  const [dialog, setDialog] = useState<'auth' | 'create' | null>(null);
  const [tab, setTab] = useState<Tab>(currentTab);
  const [selected, setSelected] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = useResource<Match[]>('/matches', null, revision);
  const account = useResource<User>(token ? '/auth/me' : null, token, 0);
  const { match, connection, chatVersion, error } = useLiveMatch(selected);
  const user = account.data;
  useEffect(() => {
    const change = () => setTab(currentTab());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (!selected && matches.data?.length) setSelected(matches.data[0]!.id);
  }, [matches.data, selected]);
  useEffect(() => {
    if (account.error.includes('Session expired') || account.error.includes('Sign in required')) {
      sessionStorage.removeItem('kb-token'); setToken(null);
    }
  }, [account.error]);
  function navigate(next: Tab) { window.location.hash = next; setTab(next); }
  function saveToken(value: string) {
    sessionStorage.setItem('kb-token', value); setToken(value); setDialog(null);
  }
  function signOut() { sessionStorage.removeItem('kb-token'); setToken(null); }
  async function control(action: 'start' | 'pause' | 'step') {
    if (!match) return;
    setBusy(true); setActionError('');
    try {
      await api('/admin/matches/' + match.id + '/' + action, token, {});
    } catch (err) { setActionError(errorText(err)); }
    finally { setBusy(false); }
  }
  const props = match ? { match, token, user: token ? user : null, refresh: match.sequence, signIn: () => setDialog('auth') } : null;
  return <>
    <header className="site-header"><div className="header-inner kb-container">
      <a className="brand-link" href="#commentary" aria-label="Krikbuzz Live match centre"><Brand /></a>
      <span className="header-divider" />
      <span className="header-section">Cricket match centre</span>
      <div className="header-account">{token && user ? <>
        <span className="account-name"><UserRound size={17} /> {user.display_name}</span>
        <button className="header-button" onClick={signOut}>Sign out</button>
      </> : <button className="header-button" onClick={() => setDialog('auth')}><LogIn size={17} /> Sign in</button>}</div>
    </div></header>
    <main className="kb-container page">
      <div className="page-heading"><div><div className="eyebrow">Cricket coverage</div><h1>Match centre</h1>
        <p>Scores, analysis and fan engagement in one place.</p></div>
        {token && user?.role === 'admin' && <button className="kb-button" onClick={() => setDialog('create')}><Plus size={17} /> Create match</button>}
      </div>
      {matches.error && <div className="error" role="alert">{matches.error} <button className="text-button" onClick={() => setRevision(v => v + 1)}>Retry</button></div>}
      {matches.loading && !matches.data && <p role="status">Loading matches…</p>}
      {matches.data && !matches.data.length && <section className="panel empty-match">
        <h2>No matches yet</h2><p className="muted">An administrator can create a simulated match to begin coverage.</p>
        {!token && <button className="kb-button kb-button--primary" onClick={() => setDialog('auth')}>Sign in</button>}
      </section>}
      {!!matches.data?.length && <div className="match-picker"><label htmlFor="match-select">Match</label>
        <select id="match-select" className="kb-input" value={selected ?? ''} onChange={e => { setSelected(e.target.value); setActionError(''); }}>
          {matches.data.map(m => <option value={m.id} key={m.id}>{m.title}</option>)}
        </select></div>}
      {error && <p className="error" role="alert">{error}</p>}
      {match && props && <>
        <div className="match-title"><div><span className="eyebrow">T20 · Simulated cricket</span><h2>{match.title}</h2></div>
          {token && user?.role === 'admin' && <div className="admin-controls">
            {match.status !== 'completed' && <button className="kb-button" disabled={busy} onClick={() => void control(match.status === 'running' ? 'pause' : 'start')}>
              {match.status === 'running' ? <Pause size={16} /> : <Play size={16} />} {match.status === 'running' ? 'Pause' : 'Start'}</button>}
            {match.status === 'running' && <button className="kb-button" disabled={busy} onClick={() => void control('step')}>Step</button>}
          </div>}
        </div>
        {actionError && <p className="error" role="alert">{actionError}</p>}
        <Scoreboard match={match} connection={connection} />
        <nav className="match-nav" aria-label="Match sections">{tabs.map(({ id, label, icon: Icon }) =>
          <a href={'#' + id} key={id} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined}
            onClick={() => navigate(id)}><Icon size={17} />{label}</a>)}</nav>
        <div key={match.id + ':' + tab} className="match-content">
          {tab === 'commentary' && <div className="content-grid"><Commentary {...props} />
            <aside className="side-stack"><Predictions {...props} compact /><Leaderboard {...props} compact />
              <button className="ask-link" onClick={() => navigate('ask')}><Sparkles size={18} /><span>Ask the Match</span><BarChart3 size={16} /></button>
            </aside></div>}
          {tab === 'scorecard' && <Scorecard match={match} />}
          {tab === 'predictions' && <Predictions {...props} />}
          {tab === 'leaderboard' && <Leaderboard {...props} />}
          {tab === 'chat' && <Chat {...props} refresh={chatVersion} />}
          {tab === 'ask' && <AskMatch {...props} />}
        </div>
      </>}
    </main>
    <footer className="site-footer kb-container">Krikbuzz Live <span>·</span> Cricket match centre</footer>
    {dialog === 'auth' && <AuthDialog onClose={() => setDialog(null)} onToken={saveToken} />}
    {dialog === 'create' && token && <CreateMatchDialog token={token} onClose={() => setDialog(null)} onCreated={created => {
      setSelected(created.id); setRevision(v => v + 1); setDialog(null); navigate('commentary');
    }} />}
  </>;
}
