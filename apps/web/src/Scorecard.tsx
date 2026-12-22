import { useResource } from './hooks';
import type { Match } from './types';

type Innings = {
  number: number;
  batting: { name: string; runs: number; balls: number; out: boolean }[];
  bowling: { name: string; runs: number; balls: number; wickets: number }[];
};
export function Scorecard({ match }: { match: Match }) {
  const resource = useResource<Innings[]>('/matches/' + match.id + '/scorecard', null, match.sequence);
  return <section className="panel wide-panel">
    <div className="panel-heading"><div><span className="eyebrow">Match statistics</span><h2>Scorecard</h2></div></div>
    {resource.error && <p className="error">{resource.error}</p>}
    {resource.loading && !resource.data && <p role="status">Loading scorecard…</p>}
    {resource.data?.filter(i => i.number <= match.state.innings).map(innings => <div className="innings-block" key={innings.number}>
      <h3>{match.teams[innings.number - 1]?.name} · Innings {innings.number}</h3>
      <div className="table-wrap"><table><thead><tr><th>Batter</th><th>Runs</th><th>Balls</th><th>Status</th></tr></thead>
        <tbody>{innings.batting.map((p, i) => <tr key={i}><td>{p.name}</td><td>{p.runs}</td><td>{p.balls}</td>
          <td>{p.out ? 'Out' : p.balls ? 'Not out' : 'Yet to bat'}</td></tr>)}</tbody></table></div>
      <h3>Bowling</h3>
      {innings.bowling.length ? <div className="table-wrap"><table><thead><tr><th>Bowler</th><th>Overs</th><th>Runs</th><th>Wickets</th></tr></thead>
        <tbody>{innings.bowling.map((p, i) => <tr key={i}><td>{p.name}</td><td>{Math.floor(p.balls / 6)}.{p.balls % 6}</td><td>{p.runs}</td><td>{p.wickets}</td></tr>)}</tbody></table></div> :
        <p className="muted">No deliveries yet.</p>}
    </div>)}
  </section>;
}
