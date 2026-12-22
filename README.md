# Krikbuzz Live

Krikbuzz Live is a planned full-stack cricket information application. This repository provides the initial TypeScript workspace and development tooling. Application features and runtime servers have not been implemented.

## Repository layout

- `apps/web` contains the browser application workspace.
- `apps/api` contains the Node.js API workspace.
- `tsconfig.base.json` holds shared compiler settings.
- `eslint.config.js` contains the shared lint configuration.
- `ARCHITECTURE.md` describes the proposed design.

## Setup

Install Node.js 22.13 or later with npm, then run the following from the repository root.

```sh
npm ci
npm run check
```

Use `npm run dev` to watch both TypeScript projects for changes. Use `npm run build` to compile them into their respective `dist` directories. Use `npm run lint` and `npm run typecheck` for individual checks.

The workspaces currently contain empty module entry points. There is no HTTP server or browser UI to open yet.

## Environment

`.env.example` documents proposed local settings. Copy it to `.env` when runtime configuration is implemented. The current tooling does not load environment files. Keep credentials and local environment files out of Git.
