# Deploy steps (Supabase + Vercel)

1. Supabase: open your project > SQL Editor > New query > paste the contents of `supabase/schema.sql` > Run.
2. Supabase: Project Settings > API. Copy the Project URL and the `service_role` key.
3. Vercel (vercel.com): Add New > Project > import this GitHub repository.
   - Set **Root Directory** to `full-app`.
   - Add these Environment Variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `AUTH_SECRET` (any long random text), `TRAINER_PASSCODE`.
   - Deploy.
4. Open the Vercel link. Click Trainer, sign in with your passcode.

Never commit keys to GitHub. They belong only in Vercel's Environment Variables screen.
