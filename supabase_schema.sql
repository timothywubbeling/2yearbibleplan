-- Run this in your Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)

create table if not exists public.users (
  username text primary key,
  display_name text not null,
  translation text not null default 'NIV',
  theme text not null default 'light',
  created_at timestamptz not null default now()
);

alter table public.users add column if not exists theme text not null default 'light';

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

-- Grant table and sequence permissions
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on table public.users to anon, authenticated, service_role;
grant all privileges on table public.completions to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
