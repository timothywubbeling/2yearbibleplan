# Complete Deployment Guide (GitHub + Supabase + Vercel)

Follow these steps in order to host the **2-Year Bible Reading Plan** web app online so your group can use it from any phone or computer.

---

## Step 1: Create a GitHub Repository & Push Your Code

1. Go to [https://github.com/new](https://github.com/new).
2. Enter a **Repository name** (e.g., `2-year-bible-reading-plan`).
3. Choose **Public** or **Private**.
4. Leave **Add a README**, **Add .gitignore**, and **Choose a license** unchecked (the project already has them).
5. Click **Create repository**.
6. Open PowerShell in `c:\Tim\Personal\2YearBibleReadingPlan` and run (replace `<YOUR_USERNAME>` and `<REPO_NAME>` with yours):

```powershell
cd c:\Tim\Personal\2YearBibleReadingPlan
git remote add origin https://github.com/<YOUR_USERNAME>/<REPO_NAME>.git
git push -u origin main
```

---

## Step 2: Set Up Supabase (Database + Photo Storage)

1. Go to [https://supabase.com](https://supabase.com) and sign in (you can sign in with GitHub).
2. Click **New Project**, choose an organization, give it a name (e.g., `bible-reading-plan`), set a database password, pick a region near you, and click **Create new project**.
3. Wait ~1–2 minutes for the project to finish provisioning.
4. In the left sidebar, click **SQL Editor** → **New query**.
5. Paste the entire SQL block below and click **Run**:

```sql
create table if not exists public.users (
  username text primary key,
  display_name text not null,
  translation text not null default 'NIV',
  created_at timestamptz not null default now()
);

create table if not exists public.completions (
  id bigint generated always as identity primary key,
  username text not null references public.users(username) on delete cascade,
  day integer not null check (day >= 1 and day <= 730),
  note text not null,
  photo_path text,
  completed_at timestamptz not null default now(),
  unique (username, day)
);

-- Create public storage bucket for photo notes
insert into storage.buckets (id, name, public)
values ('note-photos', 'note-photos', true)
on conflict (id) do nothing;

-- Allow public read access to uploaded note photos
create policy "Public read access for note-photos"
on storage.objects for select
using (bucket_id = 'note-photos');
```

6. Verify you see `Success. No rows returned` (or `Success`).
7. Now get your two API credentials:
   - In the left sidebar, click **Project Settings** (gear icon) → **API** (or **Data API** / **API Keys**).
   - Copy **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`).
   - Copy the **`service_role`** secret key (reveal it and copy it — keep this secret and never commit it to GitHub).

---

## Step 3: Deploy on Vercel (Connected to GitHub)

1. Go to [https://vercel.com/new](https://vercel.com/new) and sign in with **Continue with GitHub**.
2. Find your `<REPO_NAME>` repository in the list and click **Import**.
3. In **Configure Project**:
   - **Framework Preset:** Leave as **Other**.
   - **Root Directory:** Leave as `./`.
4. Expand **Environment Variables** and add these two variables:
   - **Name:** `SUPABASE_URL` → **Value:** your Supabase Project URL
   - **Name:** `SUPABASE_SERVICE_ROLE_KEY` → **Value:** your Supabase `service_role` secret key
5. Click **Deploy** and wait ~30 seconds.
6. When finished, Vercel gives you a live URL like `https://2-year-bible-reading-plan.vercel.app`.

---

## Step 4: Test Your Live App

1. Open your live Vercel URL in a browser.
2. Enter your username at the top and click **Join / Sign In**.
3. Click **Write Note & Complete Day** on Day 1 (`Genesis 1–2`):
   - Try clicking **Save Note & Complete Day** without typing a note → it should block you and require a note.
   - Write a short note, optionally attach a photo, and click **Save Note & Complete Day**.
4. Open the **Group Progress & Notes** tab → confirm your progress bar and note (with photo) appear.
5. Click **Genesis 1–2 ↗** → confirm it opens `bible.com` (or the YouVersion Bible app on mobile).

---

## Step 5: Set Up Phone Reminders & Alarms

1. Open your live Vercel URL on your phone (or computer) and go to the **Phone Reminders (.ics)** tab.
2. Choose your **Plan Start Date**, **Daily Reminder Time**, and **Phone Alarm Lead Time**.
3. **iPhone / iPad:** Tap **Subscribe in Calendar App** → **Subscribe**.
4. **Android / Google Calendar:** Tap **Copy Subscription URL**, open [calendar.google.com](https://calendar.google.com) on desktop → **+** next to *Other calendars* → **From URL** → paste the URL (replace `webcal://` with `https://` if Google Calendar asks for `https://`), or tap **Download .ics File** and import it.

---

## Updating the App Later

Whenever you make changes to the code locally, push them to GitHub and Vercel will automatically redeploy:

```powershell
cd c:\Tim\Personal\2YearBibleReadingPlan
git add .
git commit -m "Update app"
git push
```

---

## Optional: Run Locally (Without Supabase)

If you ever want to run the app offline on your own PC using local SQLite:

```powershell
cd c:\Tim\Personal\2YearBibleReadingPlan
python server.py
```

Then open `http://localhost:8080`.
