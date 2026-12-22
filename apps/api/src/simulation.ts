export type Team = { name: string; players: string[] };
export type Event = { runs: number; extra: boolean; wicket: boolean; label: string };
export type State = {
  innings: number;
  runs: number;
  wickets: number;
  balls: number;
  firstInnings: number | null;
  striker: number;
  nonStriker: number;
  bowler: number;
  nextBatter: number;
  recent: Event[];
  overRuns: number;
  result: string | null;
};

export function initialState(): State {
  return { innings: 1, runs: 0, wickets: 0, balls: 0, firstInnings: null,
    striker: 0, nonStriker: 1, bowler: 6, nextBatter: 2, recent: [], overRuns: 0, result: null };
}

export function sampleEvent(random = Math.random): Event {
  const value = random();
  if (value < 0.035) return { runs: 0, extra: false, wicket: true, label: 'W' };
  if (value < 0.075) return { runs: 1, extra: true, wicket: false, label: 'WD' };
  const runs = value < 0.36 ? 0 : value < 0.68 ? 1 : value < 0.79 ? 2 : value < 0.81 ? 3 : value < 0.95 ? 4 : 6;
  return { runs, extra: false, wicket: false, label: String(runs) };
}

// An event belongs to the old innings and over even when it ends either one.
export function applyEvent(previous: State, event: Event) {
  if (previous.result !== null) throw new Error('Match is complete');
  const state: State = { ...previous, recent: [...previous.recent, event].slice(-12) };
  const innings = state.innings;
  const over = Math.floor(state.balls / 6) + 1;
  state.runs += event.runs;
  state.overRuns += event.runs;
  if (!event.extra) state.balls++;
  if (event.wicket) {
    state.wickets++;
    state.striker = state.nextBatter++;
  } else if (!event.extra && event.runs % 2 === 1) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
  }
  const overEnded = !event.extra && state.balls % 6 === 0;
  const inningsEnded = state.wickets >= 10 || state.balls >= 120 ||
    (innings === 2 && state.runs > (state.firstInnings ?? 0));
  const overRuns = state.overRuns;
  if (overEnded) {
    [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
    state.bowler = 6 + (state.bowler - 6 + 1) % 5;
    state.overRuns = 0;
  }
  if (inningsEnded && innings === 1) {
    const firstInnings = state.runs;
    Object.assign(state, initialState(), { innings: 2, firstInnings });
  } else if (inningsEnded) {
    const first = state.firstInnings ?? 0;
    state.result = state.runs > first ? 'Second team won' : state.runs === first ? 'Match tied' : 'First team won';
  }
  return { state, innings, over, overRuns, overEnded: overEnded || inningsEnded, inningsEnded };
}

export function bucketFor(runs: number): 'low' | 'medium' | 'high' {
  return runs <= 5 ? 'low' : runs <= 9 ? 'medium' : 'high';
}
