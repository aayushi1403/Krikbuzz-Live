import { Activity, Radio, Target } from 'lucide-react';
import type { Event, Match } from './types';

export function eventClass(event: Event) {
  return event.wicket ? 'wicket' : event.extra ? 'extra' : event.runs === 6 ? 'six' : event.runs === 4 ? 'boundary' : event.runs === 0 ? 'dot' : 'run';
}
export function eventDescription(event: Event) {
  if (event.wicket) return 'Wicket';
  if (event.extra) return 'Wide, one extra';
  if (event.runs === 0) return 'Dot ball';
  if (event.runs === 4) return 'Four runs, boundary';
  if (event.runs === 6) return 'Six runs';
  return event.runs + (event.runs === 1 ? ' run' : ' runs');
}
export function Ball({ event }: { event: Event }) {
  return <span className={'ball ball--' + eventClass(event)} title={eventDescription(event)} aria-label={eventDescription(event)}>{event.label}</span>;
}
export function Scoreboard({ match, connection }: { match: Match; connection: string }) {
  const s = match.state;
  const batting = match.teams[s.innings - 1]!;
  const fielding = match.teams[2 - s.innings]!;
  const overs = Math.floor(s.balls / 6) + '.' + s.balls % 6;
  const rate = s.balls ? (s.runs * 6 / s.balls).toFixed(2) : '0.00';
  const target = s.firstInnings === null ? null : s.firstInnings + 1;
  const remaining = 120 - s.balls;
  const required = target !== null && remaining > 0 ? (Math.max(0, target - s.runs) * 6 / remaining).toFixed(2) : '—';
  return <section className="scoreboard" aria-label="Match scoreboard">
    <div className="score-top">
      <span className={'status status--' + match.status}><span className="status-dot" />{match.status === 'running' ? 'Live simulation' : match.status}</span>
      <span className="score-top-meta"><Radio size={15} /> {connection}</span>
    </div>
    <div className="score-main">
      <div className="batting-team">
        <span className="score-label">Batting · Innings {s.innings}</span>
        <div className="team-score"><span className="team-mark">{batting.name.slice(0, 2).toUpperCase()}</span><div>
          <h2>{batting.name}</h2><div className="kb-score">{s.runs}<span className="score-slash">/{s.wickets}</span></div>
        </div></div>
      </div>
      <div className="opponent"><span className="score-label">{target ? 'First innings' : 'Fielding'}</span>
        <h3>{fielding.name}</h3><strong className="kb-number">{s.firstInnings ?? 'Yet to bat'}</strong>
      </div>
    </div>
    <div className="score-metrics">
      <div><span>Overs</span><strong>{overs} <small>/ 20</small></strong></div>
      <div><span>Run rate</span><strong>{rate}</strong></div>
      {target !== null && <><div><span>Target</span><strong>{target}</strong></div><div><span>Required rate</span><strong>{required}</strong></div></>}
      <div className="score-result"><Activity size={16} /><span>{s.result ?? (s.innings === 2 ? 'Chasing ' + target : 'First innings')}</span></div>
    </div>
    {match.status !== 'completed' && <div className="score-players">
      <div><span className="score-label">At the crease</span><strong>{batting.players[s.striker]} <i>*</i></strong><span className="player-secondary">{batting.players[s.nonStriker]}</span></div>
      <div><span className="score-label">Bowling</span><strong>{fielding.players[s.bowler]}</strong></div>
      <div className="recent"><span className="score-label"><Target size={13} /> Recent deliveries</span>
        <div className="balls">{s.recent.length ? s.recent.slice(-6).map((event, i) => <Ball key={i} event={event} />) : <span className="player-secondary">Awaiting first ball</span>}</div>
      </div>
    </div>}
  </section>;
}
