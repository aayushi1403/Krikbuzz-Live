# Architecture

## Overview

The npm monorepo contains a React/Vite browser application and a Node.js/Express API. Both use strict TypeScript. PostgreSQL is the source of truth for users, matches, deliveries, predictions, chat and AI history.

## Browser

The match centre loads fixtures over HTTP and subscribes to a match-specific WebSocket. On reconnect it fetches the latest snapshot and ignores older sequence numbers. Navigation uses URL fragments. The interface uses the preserved design tokens and application styles, with responsive layouts and native dialogs.

The browser holds its short-lived bearer token in session storage. Authenticated requests send it in the Authorization header. Public match data and chat are readable without signing in.

## API and persistence

The API validates request bodies, uses parameterized SQL and protects administrative actions with JWT roles. Passwords use salted scrypt hashes. The migration command creates the initial schema. Administrators are promoted through the local CLI.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/auth/signup`, `POST /api/auth/login` | Create a session |
| `GET /api/auth/me` | Read the signed-in identity |
| `GET /api/matches`, `GET /api/matches/:id` | List and read matches |
| `GET /api/matches/:id/deliveries`, `GET /api/matches/:id/scorecard` | Read coverage and statistics |
| `GET/POST /api/matches/:id/predictions` | Read or submit personal predictions |
| `GET /api/matches/:id/leaderboard` | Read match rankings |
| `GET/POST /api/matches/:id/chat` | Read or send messages |
| `GET/POST /api/matches/:id/questions` | Read or ask grounded questions |
| `POST /api/matches/:id/commentary` | Generate a grounded match brief |
| `POST /api/admin/matches` | Create a simulated fixture |
| `POST /api/admin/matches/:id/:action` | Start, pause or step a simulation |
| `WS /ws?matchId=:id` | Receive match snapshots and chat notifications |

## Simulation and scoring

The first listed team bats first. Each innings ends after 120 legal balls or ten wickets. A chase also ends when the target is reached. Wides add one run without consuming a legal ball. Batters rotate on odd runs and at over boundaries. The fielding team's last five listed players rotate as bowlers.

The server generates deliveries at the configured interval for running matches. A transaction locks the match row, records the delivery, updates state and settles predictions before publishing a new snapshot. Match sequence numbers also advance on status changes. The current scheduler is intended for one API process.

Fans predict the next over in the current innings using 0–5, 6–9 or 10+ runs. A submission is immutable and the window closes when that over starts. A correct bucket earns 10 points. An over ending with the innings is scored on its actual runs. Predictions for overs that never start are void. Rankings sort by points, correct predictions and name.

## Chat and AI

Chat rejects links and a small set of abusive terms. A database transaction enforces three messages per user per ten seconds. Production moderation would need a broader policy and review tools.

AI requests include the current stored match snapshot and up to 36 recent deliveries. The model is instructed to answer from this context. Questions and answers are stored per user and match. AI endpoints return an unavailable response when no key is configured. Provider errors are surfaced to the UI.

## Operational boundaries

The application uses a single API process for scheduling and WebSocket fan-out. Multi-instance deployment needs a coordinated scheduler and shared pub/sub. Use TLS, a secret manager, database backups and deployment-specific monitoring in production. Consider stronger moderation, email verification, session revocation and a managed migration system before public launch.

The original master requirements were unavailable during implementation. The scoring rules and contracts above are explicit project assumptions pending comparison with that document.
