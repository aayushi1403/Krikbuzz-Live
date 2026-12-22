# Proposed architecture

## Overview

The monorepo separates the browser application from the API. Both workspaces use TypeScript and share strict compiler settings. npm workspaces manage dependencies and root scripts coordinate checks and builds.

## Web

The web workspace will own the cricket information interface and communicate with the API over HTTP. The initial compiler configuration targets browser modules. A UI framework and bundler can be selected when interface requirements are known.

## API

The API workspace will own server-side request handling, validation and access to external cricket data sources. It targets Node.js with native ECMAScript modules. Provider credentials should remain on the server and should never be exposed to the browser.

## Data flow

The browser will request data from the API. The API will validate requests, retrieve or cache upstream data as appropriate, and return a consistent response. Live updates may use polling or a streaming transport once latency and provider constraints are established.

## Boundaries

The initial repository does not include a database, external data integration, authentication or deployment infrastructure. Choose these components as requirements become clear. If shared contracts become necessary, introduce a dedicated workspace with an explicit public interface.
