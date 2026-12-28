-- ===========================================================================
-- Command Center — migration 008: the accounts registry
--
-- Run in the Supabase SQL editor AFTER 006. Idempotent and non-destructive.
--
-- Why this exists
-- ---------------
-- Ten ventures means GitHub, Supabase, Vercel, Railway, Resend, Stripe, eBay,
-- Blob stores, API keys, domains, each under some email, some on a card,
-- some renewing. Nobody can hold that in their head and the answer to "which
-- account is that on?" should not be a search through old chats.
--
-- What it stores: WHICH account (service, label, login, console URL), WHOSE
-- (venture, who holds it), WHAT IT COSTS (plan, monthly cost, renewal,
-- billed via), and WHERE THE SECRET LIVES (a pointer such as "1Password >
-- Vantyx" or "GitHub repo secrets"). It never stores the secret itself, and
-- a trigger refuses rows whose text looks like a key, so a paste into the
-- wrong box fails loudly instead of landing in the database.
--
-- Visibility follows the venture: a Vantyx member sees Vantyx accounts.
-- Accounts with no venture (project_id null) are workspace-wide — the GitHub
-- org, the shared Supabase project — and only workspace owners see them.
-- ===========================================================================

create table if not exists accounts (
  id              uuid primary key default gen_random_uuid(),
  project_id      text references projects(id) on delete set null,  -- null = shared / infrastructure
  service         text not null,              -- 'GitHub' | 'Supabase' | 'Vercel' | 'Railway' | 'Resend' | 'Stripe' | 'eBay' | …
  label           text not null,              -- 'command-center project', 'Industrial 209 store'
  login           text not null default '',   -- the email / username it is under (an identifier, not a secret)
  url             text not null default '',   -- console / dashboard URL
  holder          text not null default '',   -- who holds the account: 'Blake', 'Brad', 'client (Marty)'
  plan            text not null default '',   -- 'Free', 'Pro', 'Hobby'
  cost_monthly    numeric not null default 0, -- USD per month (annual plans: divide by 12)
  billed_via      text not null default '',   -- 'personal card', 'Vantyx card', 'client pays'
  renews_on       date,
  secret_location text not null default '',   -- WHERE the credential lives, never the credential
  status          text not null default 'active' check (status in ('active', 'trial', 'to-cancel', 'cancelled')),
  note            text not null default '',
  created_by      uuid references auth.users default auth.uid(),
  updated_by      uuid references auth.users,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);
create index if not exists accounts_project on accounts(project_id);
create index if not exists accounts_service on accounts(service);

-- keep updated_at / updated_by fresh. Not the shared touch_updated_at():
-- since 002 that one stamps `new.owner`, which this table does not have.
create or replace function accounts_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  new.updated_by = coalesce(auth.uid(), new.updated_by, new.created_by);
  return new;
end;
$$;
drop trigger if exists accounts_touch on accounts;
create trigger accounts_touch before update on accounts
  for each row execute function accounts_touch();


-- ---------------------------------------------------------------------------
-- 1. Visibility — venture members, or any workspace owner for shared rows
-- ---------------------------------------------------------------------------
create or replace function is_workspace_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from project_members where user_id = auth.uid() and role = 'owner'
  );
$$;

alter table accounts enable row level security;
drop policy if exists "account visibility" on accounts;
create policy "account visibility" on accounts for all
  using      ((project_id is null and is_workspace_owner()) or is_member(project_id))
  with check ((project_id is null and is_workspace_owner()) or is_member(project_id));


-- ---------------------------------------------------------------------------
-- 2. The guard — this table is a map to the secrets, never the secrets
--
-- Refuses any text field that looks like a credential. Patterns cover the
-- services in use (Stripe, Supabase, GitHub, Anthropic, Resend, Vercel,
-- AWS-style, JWTs) plus the generic "long opaque token" shape. Deliberately
-- strict: a false positive costs a reworded note; a false negative puts a
-- live key in a table that every member of the venture can read.
-- ---------------------------------------------------------------------------
create or replace function looks_like_secret(v text) returns boolean
language sql immutable as $$
  select v ~ '(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}'            -- Stripe
      or v ~ 'whsec_[A-Za-z0-9]{8,}'                               -- Stripe webhook
      or v ~ 'sb_(secret|publishable)_[A-Za-z0-9_-]{8,}'           -- Supabase keys
      or v ~ 'service_role'                                        -- Supabase legacy JWT naming
      or v ~ 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'           -- JWT
      or v ~ '\m(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{8,}' -- GitHub tokens
      or v ~ 'sk-ant-[A-Za-z0-9_-]{8,}'                            -- Anthropic
      or v ~ '\mre_[A-Za-z0-9]{8,}'                                -- Resend
      or v ~ 'vercel_blob_rw_[A-Za-z0-9_]{8,}'                     -- Vercel Blob
      or v ~ '\mAKIA[0-9A-Z]{16}\M'                                -- AWS access key id
      or v ~ '-----BEGIN [A-Z ]*PRIVATE KEY-----'                  -- PEM
      or v ~ '\m[A-Za-z0-9_-]{40,}\M';                             -- generic long opaque token
$$;

create or replace function accounts_reject_secrets() returns trigger
language plpgsql as $$
begin
  if looks_like_secret(new.login) or looks_like_secret(new.url)
     or looks_like_secret(new.secret_location) or looks_like_secret(new.note)
     or looks_like_secret(new.label) or looks_like_secret(new.plan) then
    raise exception 'That looks like a secret. This table records WHERE a credential lives, never the credential itself.';
  end if;
  return new;
end;
$$;

drop trigger if exists accounts_no_secrets on accounts;
create trigger accounts_no_secrets before insert or update on accounts
  for each row execute function accounts_reject_secrets();


-- ---------------------------------------------------------------------------
-- 3. Activity — a partner changing an account shows up in the feed
-- ---------------------------------------------------------------------------
create or replace function activity_from_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into activity (project_id, actor, kind, task_id, summary)
  values (new.project_id, actor_of(coalesce(new.updated_by, new.created_by), null), 'account', null,
          left(new.service || ' — ' || new.label, 180));
  return new;
end;
$$;

drop trigger if exists account_activity on accounts;
create trigger account_activity after insert or update on accounts
  for each row execute function activity_from_account();


-- ---------------------------------------------------------------------------
-- 4. Seed — the accounts the repos themselves reveal, as of 2026-12-28
--
-- Only what is already public or structural: service, label, venture, who
-- holds it, and the console URL. Logins, plans, costs, renewal dates and
-- WHERE EACH SECRET LIVES are deliberately not in this file — this repo is
-- public, and a map to the credentials is itself sensitive. Fill those in
-- from the app's Accounts sheet; they then live only in the database.
-- Rows are keyed on (service, label) so re-running never duplicates.
-- ---------------------------------------------------------------------------
insert into accounts (project_id, service, label, url, holder)
select v.project_id, v.service, v.label, v.url, v.holder
from (values
  -- shared / infrastructure
  (null::text,  'GitHub',      'blake27w (all repos)',          'https://github.com/blake27w',                'Blake'),
  (null,        'Supabase',    'command-center project',        'https://supabase.com/dashboard',             'Blake'),
  (null,        'Anthropic',   'Claude API (daily agent)',      'https://console.anthropic.com',              'Blake'),
  (null,        'Railway',     'command-center worker',         'https://railway.app',                        'Blake'),
  -- per venture
  ('vantyx',    'Vercel',      'vantyx-iota (practice site)',   'https://vantyx-iota.vercel.app',             'Blake'),
  ('vantyx',    'Stripe',      'FieldBook (client build)',      'https://dashboard.stripe.com',               'client'),
  ('magnolia',  'Vercel',      'magnolia-shed-company',         'https://magnolia-shed-company.vercel.app',   'Blake'),
  ('magnolia',  'Vercel Blob', 'magnolia-media store',          'https://vercel.com',                         'Blake'),
  ('magnolia',  'Resend',      'quote-form email',              'https://resend.com',                         'Blake'),
  ('magnolia',  'Domain',      'magnoliashed.com',              '',                                           'Blake'),
  ('mdvalve',   'Railway',     'closure-radar',                 'https://railway.app',                        'Blake'),
  ('mdvalve',   'Resend',      'closure-radar digest',          'https://resend.com',                         'Blake'),
  ('mdvalve',   'eBay',        'Industrial 209 store',          'https://www.ebay.com/str/industrial209',     'client (Marty)'),
  ('mdvalve',   'Stripe',      'Industrial 209 site checkout',  'https://dashboard.stripe.com',               'client (Marty)'),
  ('rackpay',   'Stripe',      'Rack Pay',                      'https://dashboard.stripe.com',               'Blake'),
  ('rackpay',   'Supabase',    'rackpay-api database',          'https://supabase.com/dashboard',             'Blake'),
  ('pool',      'Vercel',      'poolroompro-control-plane',     'https://vercel.com',                         'Blake'),
  ('edge',      'Vercel',      'Edge Tracker',                  'https://vercel.com',                         'Blake'),
  ('edge',      'Supabase',    'Edge Tracker database',         'https://supabase.com/dashboard',             'Blake'),
  ('scout',     'Railway',     'scout-backend',                 'https://railway.app',                        'Blake'),
  ('tcb',       'Shopify',     'threechordbourbon.com',         '',                                           'client (Neil)')
) as v(project_id, service, label, url, holder)
where not exists (
  select 1 from accounts a where a.service = v.service and a.label = v.label
);


-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------
--   select service, label, coalesce(project_id, '(shared)') as venture, holder
--   from accounts order by project_id nulls first, service, label;
--
-- And that the guard bites (expect an error, nothing inserted):
--   insert into accounts (service, label, note) values ('Stripe', 'oops', 'sk_live_abcdefghijklmnop');
