# Empathy Arena (Next.js + Supabase + Claude)

Live empathy training for Orange Health Labs Control Tower agents. Agents join with a PIN and a name (no Claude account).
The trainer signs in with a passcode. Scoring and question generation run on the server, so the Anthropic key is never in the browser.

## What you need (about 20 minutes)
1. **Supabase project** (free tier is fine): supabase.com > New project.
   - SQL Editor > New query > paste `supabase/schema.sql` > Run.
   - Project Settings > API: copy the **Project URL** and the **service_role** key.
2. **Anthropic API key**: console.anthropic.com > API keys.
3. **A host for Next.js**: Vercel is simplest (import this folder from GitHub, or `npx vercel`). Any Node host also works: `npm install && npm run build && npm start`.
4. **Environment variables** on the host (see `.env.example`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `AUTH_SECRET`, `TRAINER_PASSCODE`.
5. Deploy, open the URL. The trainer clicks **Trainer**, signs in, and sees a setup check at the top of the page if anything is missing.

Scoring calls take roughly 5-20 seconds. API routes ask for 60s (`maxDuration`). If your hosting plan caps functions lower, scoring will fail, so pick a plan or host that allows 60s.

## Running a session
Trainer: Knowledge & questions (review/approve) > Live session > pick mode, questions, seconds, difficulty, feedback timing > Create > share the PIN > Start > Next / Reveal > End.
Agents: open the same URL, enter PIN and name or employee ID. **Use employee IDs**: progress is tracked by the typed name.
After a session ends, everything stays in Supabase: reopen it from "Past and open sessions", download CSV/Excel, see trends in Progress.

## How it is built
- `lib/kb.js` question derivation, per-agent allocation (balanced by difficulty and competency, avoids history).
- `lib/ai.js` Claude prompts: evaluation, chat simulation, question generation.
- `lib/handlers.js` all API routes; `lib/store.js` Supabase access; `lib/auth.js` signed tokens.
- `public/app.js` the browser UI; it polls every ~1.8s (not websockets).
- `data/seed.json` the knowledge base extracted from your workbook. It is loaded into Supabase on first run; after that the database copy is the source of truth.
- Reference answers are never sent to an agent before the trainer reveals them; agents cannot write scores.

## Tests
`tests/e2e.mjs` runs 55 checks against a running server using `MOCK_STORE=1 MOCK_AI=1` (no keys needed).
It tests logic and plumbing only. It does not test real Claude judgement or real Supabase.
