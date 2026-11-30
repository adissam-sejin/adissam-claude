-- AI 카톡방 — Supabase SQL Editor 에 붙여넣고 Run 하세요.
create table if not exists posts (
  id uuid primary key,
  platform text not null check (platform in ('naver','tistory','instagram','threads')),
  status text not null,
  title text not null default '',
  brief text not null default '',
  content text not null default '',
  hashtags jsonb not null default '[]',
  slides jsonb not null default '[]',
  review_score int,
  review_notes text not null default '',
  revision_note text not null default '',
  revision_count int not null default 0,
  publish_error text not null default '',
  published_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_status_idx on posts(status);

create table if not exists messages (
  id uuid primary key,
  sender text not null,
  text text not null default '',
  kind text not null default 'text',
  role text,
  post_id uuid references posts(id) on delete set null,
  state text,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists messages_created_idx on messages(created_at);
create index if not exists messages_state_idx on messages(state);

create table if not exists settings (
  key text primary key,
  value jsonb not null default '{}'
);

create table if not exists locks (
  name text primary key,
  until timestamptz not null default 'epoch'
);

-- 예전 버전에서 업그레이드하는 경우
alter table messages add column if not exists role text;
alter table messages add column if not exists source text;

-- 서버(service_role 키)만 접근하도록 RLS 켜고 정책은 만들지 않습니다.
alter table posts enable row level security;
alter table messages enable row level security;
alter table settings enable row level security;
alter table locks enable row level security;
