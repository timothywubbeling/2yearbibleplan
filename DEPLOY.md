# Deploying to Supabase + Vercel

## 1. Set Up Supabase
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase dashboard, paste the contents of `supabase_schema.sql`, and click **Run**.
   - This creates the `users` table, `completions` table, and a public `note-photos` Storage bucket.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **service_role secret key** (`SUPABASE_SERVICE_ROLE_KEY`)

## 2. Deploy to Vercel
1. Push this repository to GitHub (or deploy directly with `npx vercel`).
2. Import the project in [vercel.com](https://vercel.com) (Framework Preset: **Other**).
3. In **Settings → Environment Variables**, add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
4. Deploy!

## 3. Share with Your Group
- Send the live Vercel URL (e.g. `https://your-app.vercel.app`) to everyone doing the plan.
- Each person enters their username at the top, writes their mandatory daily reflection note (and optional photo), and can subscribe to the **Phone Reminders (.ics)** tab using the live `webcal://` link.
