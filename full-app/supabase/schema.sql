-- Empathy Arena schema. Run once in Supabase: SQL Editor > New query > paste > Run.
-- All tables share one shape. The app only talks to them from the server with the service-role key.
create table if not exists kb       (id text primary key, pin text, data jsonb not null, updated_at timestamptz default now());
create table if not exists sessions (id text primary key, pin text, data jsonb not null, updated_at timestamptz default now());
create table if not exists players  (id text primary key, pin text, data jsonb not null, updated_at timestamptz default now());
create table if not exists answers  (id text primary key, pin text, data jsonb not null, updated_at timestamptz default now());
create table if not exists profiles (id text primary key, pin text, data jsonb not null, updated_at timestamptz default now());
create index if not exists players_pin on players(pin);
create index if not exists answers_pin on answers(pin);
-- Lock the tables: with RLS on and no policies, the public anon key can read/write nothing.
alter table kb enable row level security;
alter table sessions enable row level security;
alter table players enable row level security;
alter table answers enable row level security;
alter table profiles enable row level security;
