export type Event = { runs: number; extra: boolean; wicket: boolean; label: string };
export type Team = { name: string; players: string[] };
export type Match = {
  id: string; title: string; teams: Team[]; status: 'scheduled' | 'running' | 'paused' | 'completed';
  sequence: number;
  state: {
    innings: number; runs: number; wickets: number; balls: number; firstInnings: number | null;
    striker: number; nonStriker: number; bowler: number; recent: Event[]; result: string | null;
  };
};
export type User = { id: string; display_name: string; role: 'fan' | 'admin' };
export type Delivery = { sequence: string; innings: number; over_number: number; event: Event };
export type Prediction = {
  id: string; innings: number; over_number: number; bucket: string; actual_runs: number | null; points: number; status: string;
};
export type Ranking = { id: string; display_name: string; points: number; correct: number; total: number };
export type ChatMessage = { id: string; display_name: string; message: string; created_at: string };
export type Question = { question: string; answer: string };
