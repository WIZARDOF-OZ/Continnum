# Continuum

**Continuum** is a cross-LLM context synthesizer, 3D memory observatory, and automatic failover workspace. It stops "AI amnesia" and rate-limit interruptions when you switch between **ChatGPT**, **Claude**, **Gemini**, or local models during a long project.

Instead of re-explaining your entire problem or watching a new model repeat something that already failed, Continuum turns long chat transcripts into one clean memory list and works **with or without paid API keys**.

---

## Why Continuum Exists (What It Does)

When you debug code or plan a system across multiple AI assistants:

1. You hit message caps or `429` rate limits on one AI and move to another.
2. You paste 2,000+ lines of raw conversation, or re-type your setup from memory.
3. The new AI suggests the exact broken fix you already tested two hours ago.

**Continuum solves this in four steps:**

1. **Import**: Drop exported chats from ChatGPT (`conversations.json`), Claude (`.json`), Gemini Takeout, raw Markdown/text, or capture active web chats with the built-in browser extension bundle (**Grabber .zip**).
2. **Synthesize**: Extract four kinds of structured memory nodes from noisy chat logs, either via Gemini (`POST /api/synthesize`) or 100% offline in your browser using the keyless **Local Rule Extractor**:
   - **Avoid (`failed_approach`)**: things already tried that failed (prevents repeating mistakes)
   - **Locked (`decision`)**: confirmed architectural or product choices
   - **Fact (`fact`)**: verified constraints, stack details, and root causes
   - **Open (`open_task`)**: remaining next steps and TODOs
3. **Inspect & Chat with Auto-Failover**: Explore your memory nodes inside an interactive 3D constellation, or chat directly through an ordered provider failover chain (`Gemini 4 Hydrogen` -> `Gemini 3.1 Flash Lite` -> `Local LLM` -> `OpenAI` -> `Claude`). If a provider fails or hits `429`, Continuum automatically routes to the next ready provider in real time.
4. **Handoff Anywhere**: Compile all active memory nodes into a compact prompt packet tailored for **Claude Web (XML)**, **ChatGPT (Markdown)**, **Gemini (Markdown)**, or **Universal (Plain Text)**, ready to paste into any free or paid web chat.

---

## Who Should Use It

- **Software developers & indie builders** switching between ChatGPT, Claude, Gemini, or Ollama while debugging complex codebases.
- **Free-tier AI users** who frequently hit chat limits and need clean cross-provider handoffs without losing technical context.
- **Students & technical researchers** merging multi-tool findings into one searchable local vault.
- **Privacy-conscious teams** who want browser-local storage (`localStorage` + JSON export backups) and optional local-LLM support before touching cloud APIs.

---

## Architecture (In Plain English)

Continuum runs as a **single lightweight Node.js + Express app** serving a fast vanilla ES Module + WebGL (Three.js) frontend. Your threads, guardrails, and chat turns live locally in your browser Vault (`localStorage`), while optional AI API keys stay strictly on the backend server.

```mermaid
flowchart LR
  User["Browser UI & Mobile Sheet<br/>(Import · Memory · Chat · Handoff)"] --> Vault["Local Vault<br/>(localStorage + JSON Backup)"]
  User --> LocalExt["Offline Browser Logic<br/>(Parsers · Local Rule Extractor · Handoff Compiler)"]
  User --> Three["3D Spatial Observatory<br/>(Lazy-loaded Three.js WebGL Stage)"]
  User -->|"POST /api/synthesize & /api/chat"| API["Express API Server<br/>(server/index.js)"]
  API --> Router["FailoverOrchestrator<br/>(Automatic Retry / Fallback Chain)"]
  Router --> Gemini["Gemini 4 Hydrogen / 3.1 Flash Lite"]
  Router --> LocalLLM["Local LLM (Ollama / LM Studio)"]
  Router --> Cloud["Optional OpenAI / Anthropic"]
```

### How the Pieces Work Together

1. **Client State & Local Vault (`src/core/`)**
   - `vault.js` saves imported threads, synthesized memory nodes, chat history, and provider preferences directly in browser `localStorage` (`continuum-vault`), with one-click JSON export/restore and prototype-pollution sanitization.
   - `state.js` + `events.js` connect the UI panels and the 3D observatory cleanly over an event bus.
2. **Parsers & Offline Intelligence (`src/parsers/`, `src/synthesis/`, `src/handoff/`)**
   - `parsers/` auto-detects and normalizes ChatGPT tree exports (`mapping`), Claude JSON exports, Gemini exports, and plain text.
   - `localExtractor.js` distills failed approaches, decisions, facts, and open tasks directly inside your browser without needing an API key.
   - `compiler.js` builds platform-tuned handoff packets (`Claude XML`, `ChatGPT MD`, `Gemini MD`, `Universal TXT`) with token-estimate comparisons.
   - `extensionBuilder.js` generates a downloadable **Manifest V3** browser extension `.zip` (`Continuum Chat Grabber`) directly on the client with zero server calls.
3. **3D Observatory (`src/scene/`)**
   - Lazy-loaded after UI panels mount so mobile/desktop controls become interactive immediately while Three.js streams in a separate `three-vendor` chunk.
   - Renders the central dual-gyroscope `MemoryCore`, orbital `memoryNodes` connected by live filaments, grounded `ProviderTotems`, and animated `FailoverArcs` when routing jumps between providers.
   - Adapts camera framing dynamically to stay centered beside the desktop right rail or above the mobile bottom sheet.
4. **Express Backend (`server/`)**
   - `server/index.js` serves the Vite frontend in dev mode or `dist/` in production, adds security headers, same-host/configured CORS checks, and `/api` rate limiting.
   - `server/lib/failover.js` runs tasks sequentially across configured providers with simulated `429` support (`Sim 429`) for safe testing.
   - `server/routes/chat.js` includes SSRF protection for custom local LLM endpoints and compiles active memory guardrails into system instructions.

---

## Quick Start

### 1. Prerequisites

- **Node.js 18+** (recommended Node 20+) and **npm**

### 2. Install & Run (Works Without API Keys)

```bash
git clone https://github.com/WIZARDOF-OZ/Continnum.git
cd continuum
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:3000** in your browser.

> **No API key configured?** Click **Load Sample** in the **Import** tab, switch synthesis mode to **Local Extractor** inside the **Memory** tab (or click **Synthesize** directly; Continuum falls back cleanly), then inspect the 3D constellation and copy your compiled brief from **Handoff**.

### 3. Production Build & Test

```bash
npm test       # Runs parser, extractor, compiler, failover, and live API checks
npm run build  # Builds optimized production assets into dist/
npm start      # Serves the production dist/ bundle on PORT (default 3000)
```

---

## Testing on Mobile Devices (Same Wi-Fi / LAN)

Continuum adapts automatically across phones (`320px+`), landscape phones, tablets, and desktops with coarse-pointer touch hit targets and safe-area padding.

To open it on your phone over local Wi-Fi:

```bash
# 1. Build production assets
npm run build

# 2. Start listening on your LAN interface
HOST=0.0.0.0 PORT=3000 npm start
```

On Windows PowerShell:

```powershell
npm run build
$env:HOST="0.0.0.0"; npm start
```

Then visit `http://<your-computer-local-ip>:3000` on your phone browser. Continuum automatically permits same-host origins (`http://<your-ip>:3000`).

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env` to Git):

| Variable             | Required | Default     | Description                                                                            |
| :------------------- | :------- | :---------- | :------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`     | Optional | -           | Enables server-side Gemini synthesis & Gemini chat models                              |
| `LOCAL_LLM_BASE_URL` | Optional | -           | OpenAI-compatible local server URL (e.g. `http://localhost:11434/v1` for Ollama)       |
| `LOCAL_LLM_MODEL`    | Optional | `llama3.2`  | Model name sent to your local OpenAI-compatible endpoint                               |
| `OPENAI_API_KEY`     | Optional | -           | Enables optional OpenAI GPT-4o fallback in the chain                                   |
| `ANTHROPIC_API_KEY`  | Optional | -           | Enables optional Claude Sonnet fallback in the chain                                   |
| `PORT`               | Optional | `3000`      | Port for Express API and frontend server                                               |
| `HOST`               | Optional | `127.0.0.1` | Host interface (`0.0.0.0` for Docker, cloud, or LAN mobile access)                     |
| `CORS_ORIGINS`       | Optional | -           | Comma-separated extra allowed origins when frontend & backend live on separate domains |

---

## Deploying to Cloud Hosts (Render, Railway, Fly.io, VPS)

Continuum compiles into a single self-contained Node service:

- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Environment**: Set `NODE_ENV=production`, `HOST=0.0.0.0`, and any optional provider keys (`GEMINI_API_KEY`, etc.).

---

## Project Structure

```text
continuum/
├── server/
│   ├── index.js                 # Express app, security headers, CORS, rate limit & static/Vite server
│   ├── lib/
│   │   ├── failover.js          # Multi-provider FailoverOrchestrator chain engine
│   │   └── gemini.js            # @google/genai wrapper with structured JSON schema synthesis
│   └── routes/
│       ├── chat.js              # POST /api/chat (failover + SSRF-safe local/cloud proxy)
│       ├── providers.js         # GET /api/providers (provider availability status without keys)
│       └── synthesize.js        # POST /api/synthesize (transcript -> 4-category guardrails)
├── src/
│   ├── index.html               # Spatial observatory shell & responsive sheet markup
│   ├── main.js                  # Fast HUD mount, lazy 3D hydration & keyboard/touch wiring
│   ├── core/                    # Event bus, reactive AppState, Local Vault, safe UUID, SVG icons
│   ├── parsers/                 # ChatGPT, Claude, Gemini & plain-text chat parsers
│   ├── synthesis/               # Keyless browser-side LocalRuleExtractor
│   ├── handoff/                 # Multi-format HandoffCompiler & Chrome MV3 ZIP builder
│   ├── panels/                  # TopBar, ImportHub, MemoryEditor, ChatConsole, HandoffPanel, Toast
│   ├── scene/                   # Three.js Observatory, MemoryCore, ProviderTotems, OrbitalNodes, FailoverArcs
│   └── styles/
│       └── theme.css            # Layered CSS architecture, hairline UI tokens & responsive rules
├── tests/
│   └── verify.mjs               # Automated parser, extractor, compiler, failover & API tests
├── .github/
│   ├── dependabot.yml           # Weekly automated npm & GitHub Actions dependency updates
│   └── workflows/
│       ├── ci.yml               # Lint, Vite production build, test suite & audit checks
│       ├── codeql.yml           # CodeQL static security analysis (JavaScript/TypeScript)
│       └── dependency-review.yml # PR dependency vulnerability gate
├── .husky/                      # Local Git pre-commit (lint-staged) & commit-msg (commitlint) hooks
├── commitlint.config.js         # Conventional Commits enforcement rule
├── eslint.config.js             # ESLint 10 flat configuration for Node & browser modules
├── .env.example                 # Safe environment variable template
├── .gitignore                   # Excludes node_modules, dist, .env secrets, media & OS artifacts
├── package.json                 # Dependencies, lint-staged config & scripts
└── vite.config.js               # Canonical path resolution + Three.js chunk code-splitting
```

---

## Git Automation & Security Checks

- **GitHub Actions CI (`.github/workflows/ci.yml`)**: Runs `npm ci`, `npm run lint`, `npm run build`, `npm test`, and high-severity production dependency audits (`npm audit --omit=dev --audit-level=high`) on pushes and pull requests to `main`.
- **CodeQL Analysis (`.github/workflows/codeql.yml`)**: Scans JavaScript modules with `github/codeql-action@v4` (`security-extended` queries) on pushes, pull requests, weekly schedule, and manual dispatch.
- **PR Dependency Review & Dependabot (`.github/workflows/dependency-review.yml`, `.github/dependabot.yml`)**: Flags vulnerable dependencies on pull requests and opens weekly npm / Actions dependency updates.
- **Local Git Hooks (`.husky/`, `lint-staged`, `commitlint`)**: Pre-commit runs ESLint (`--max-warnings=0`) on staged JS/MJS files; commit-msg enforces Conventional Commit formatting.

---

## Available Scripts

| Command         | Purpose                                                                                                            |
| :-------------- | :----------------------------------------------------------------------------------------------------------------- |
| `npm run dev`   | Starts Express API + Vite HMR middleware in development mode                                                       |
| `npm run build` | Builds frontend chunks into `dist/`                                                                                |
| `npm start`     | Runs Express in production mode serving `dist/`                                                                    |
| `npm run lint`  | Runs ESLint (`--max-warnings=0`) across all Node, test, and browser files                                          |
| `npm run lint:fix` | Auto-fixes formatting/lint rules where supported                                                                |
| `npm test`      | Runs automated checks (`tests/verify.mjs`) covering parsers, synthesis, compiler, failover, and live API endpoints |
| `npm run verify` | Runs `lint`, `build`, and `test` sequentially                                                                     |
