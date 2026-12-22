# Krikbuzz Live

A cricket match centre with a React and Vite frontend, Express API, PostgreSQL persistence and WebSocket updates. Matches are server-simulated T20 fixtures. The application does not ingest a real-world cricket feed.

## Local setup

Install Node.js 22.13 or later, npm and PostgreSQL 17. Docker Compose can provide the database.

1. Install dependencies and create your local environment file.

   ```powershell
   npm ci
   Copy-Item .env.example .env
   ```

2. Set `JWT_SECRET` in `.env` to a random value of at least 32 characters. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Set `OPENAI_API_KEY` if you want AI commentary and questions. Keep this file private.

3. Start PostgreSQL and apply the schema.

   ```powershell
   docker compose up -d --wait
   npm run migrate -w @krikbuzz/api
   ```

   For an existing PostgreSQL server, set `DATABASE_URL` to its connection string and skip Compose.

4. Optionally create a simulated fixture, then start both development servers.

   ```powershell
   npm run seed -w @krikbuzz/api
   npm run dev
   ```

   Open http://localhost:3000. The API listens on http://localhost:4000.

5. To control a match, sign up in the UI, promote the registered email, and sign in again.

   ```powershell
   npm run promote -w @krikbuzz/api -- fan@example.com
   ```

   Administrators can create fixtures and start, pause or step a running simulation. Each seed command creates another fixture. Stop the development servers with Ctrl+C.

## Features

- Live scoreboard, current batters and bowler, recent deliveries, run rates and target.
- Ball-by-ball coverage and batting and bowling scorecards.
- JWT sign-up and sign-in with password hashing and role-protected administration.
- Over predictions, locking, scoring and match leaderboards.
- Persistent fan chat with moderation and rate limits.
- Database-grounded AI match briefs and Ask the Match with conversation history. AI requires a configured OpenAI key and sends the question and match context to the provider.
- Responsive interface with keyboard-accessible controls, reduced-motion support and shared design tokens.

## Checks

```powershell
npm run check
npm run test
```

The test command covers simulation rules. For database-backed integration tests, build first and point `TEST_DATABASE_URL` at an isolated test database. The suite creates users and matches in that database.

```powershell
npm run build
$env:TEST_DATABASE_URL = "postgresql://user:password@localhost:5432/krikbuzz_test"
node scripts/integration.mjs
```

## Configuration

See `.env.example` for database, JWT, origin, simulation and AI settings. The Vite development server proxies `/api` and `/ws` to port 4000. If you change the API port, update `apps/web/vite.config.ts` accordingly. For a separately hosted API, set `VITE_API_URL` to its origin at frontend build time and configure `WEB_ORIGIN` on the API.

Build output, local environment files and dependencies are ignored by Git. The initial SQL schema lives in `apps/api/sql/001.sql`. For deployment, serve `apps/web/dist` through a static host and run `node apps/api/dist/index.js` with the API environment and SQL directory available.

## Project documents

- [Architecture](ARCHITECTURE.md) describes boundaries, contracts and simulation rules.
- [Visual audit](VISUAL-AUDIT.md) records the initial empty workspace audit.
- `apps/web/styles/design-system.css` contains the preserved design foundation.

The original master M1–M7 document was unavailable in the repository and conversation context. The implementation follows the capabilities named in the supplied UI specification. Exact compliance with any additional master requirements remains unverified.
