-- 내 강의 · 다시보기 강의실 · 라이브 참여 · 자동 수료 (운영자 결정, 2026-12-08)
--  · 수강 확인: 회원이 "들었어요"라고 올리거나 관리자가 등록한다. 확인된 강의만 다시보기가 열린다.
--  · 회차 도장: 라이브에 참여했거나(관리자가 체크), 다시보기를 강의 길이의 60% 이상 재생하면 찍힌다.
--  · 수료: 회차의 90% 이상을 들으면 자동으로 수료가 되고 수료증이 나온다.
--  · 수료증 이름: 본명이든 별명이든 회원이 정한다. 다른 회원에게는 보이지 않는다.
-- 회원이 직접 "도장 신청"을 하던 방식은 없앤다.

insert into public.settings (key, value, label) values
  ('replay_percent',   '60', '다시보기로 인정하는 재생 시간 (강의 길이의 %)'),
  ('complete_percent', '90', '수료로 인정하는 회차 비율 (%)')
on conflict (key) do nothing;
update public.settings set label = '강의 회차 도장 1개에 주는 별 (라이브 참여 또는 다시보기)' where key = 'star_lecture_stamp';

-- ───────────────────────── 표 ─────────────────────────
alter table public.enrollments
  add column status text not null default 'approved' check (status in ('requested', 'approved')),
  add column decided_at timestamptz;
create index enrollments_waiting on public.enrollments (created_at) where status = 'requested';

-- 강의의 회차: 제목, 다시보기 주소, 길이, 회차 안내 글
create table public.course_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  no int not null check (no between 1 and 99),
  title text not null default '' check (char_length(title) <= 80),
  video_url text check (video_url is null or char_length(video_url) <= 300),
  duration_min int check (duration_min is null or duration_min between 1 and 600),
  body text not null default '' check (char_length(body) <= 5000),
  live_on date,
  created_at timestamptz not null default now(),
  unique (course_id, no)
);

-- 회원이 회차마다 무엇을 했는지: 라이브 참여(관리자 체크), 다시보기 재생 시간
create table public.session_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null references public.course_sessions(id) on delete cascade,
  live boolean not null default false,
  live_at timestamptz,
  watched_seconds int not null default 0,
  last_tick_at timestamptz,
  replay_at timestamptz,
  primary key (user_id, session_id)
);

-- 수료증에 들어갈 이름 (본인과 관리자만 본다)
create table public.cert_names (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  updated_at timestamptz not null default now()
);

alter table public.course_sessions  enable row level security;
alter table public.session_progress enable row level security;
alter table public.cert_names       enable row level security;

-- 회차(다시보기 주소 포함)는 관리자만 표에서 직접 읽고 쓴다. 회원은 get_course_room 으로만 받는다.
grant select, insert, update, delete on public.course_sessions to authenticated;
create policy "admin all" on public.course_sessions for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select on public.session_progress to authenticated;
create policy "own or admin" on public.session_progress for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.cert_names to authenticated;
create policy "own or admin" on public.cert_names for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- 수강 신청 내역은 본인과 관리자만 본다 (전에는 모든 회원이 볼 수 있었다).
drop policy "members read" on public.enrollments;
create policy "own or admin" on public.enrollments for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ───────────────────────── 예전 방식 치우기 ─────────────────────────
drop function public.set_enrollment(uuid, boolean);
drop function public.stamp_lecture(uuid, int, text);
drop function public.cancel_lecture_stamp(uuid);
drop function public.admin_decide_stamp(uuid, boolean);
drop function public.admin_approve_all_stamps();
drop function public.admin_grant_stamps(uuid, uuid[]);
drop function private.approve_stamp(uuid);
delete from public.lecture_stamps where status = 'requested';

-- ───────────────────────── 속에서 쓰는 함수 ─────────────────────────
create function private.is_enrolled(p_uid uuid, p_course uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.enrollments where user_id = p_uid and course_id = p_course and status = 'approved')
$$;

-- 다시보기로 인정받으려면 재생해야 하는 시간(초). 길이를 모르면 null.
create function private.need_seconds(p_duration_min int) returns int
language sql stable set search_path = '' as $$
  select case when p_duration_min is null then null
              else ceil(p_duration_min * 60 * private.setting_int('replay_percent', 60) / 100.0)::int end
$$;

-- 한 회차를 들은 것으로 인정됐을 때: 도장을 찍고 별을 주고, 수료 기준을 넘었으면 수료 처리한다.
create function private.after_session_done(p_uid uuid, p_session uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  s public.course_sessions; n int; got int := 0; total int; done int;
  cm public.completions; completed boolean := false;
begin
  select * into s from public.course_sessions where id = p_session;
  insert into public.lecture_stamps (user_id, course_id, session_no, status, decided_at)
  values (p_uid, s.course_id, s.no, 'approved', now())
  on conflict (user_id, course_id, session_no) do nothing;
  get diagnostics n = row_count;
  -- 별은 회차마다 한 번만 (체크를 풀었다 다시 해도 또 주지 않는다)
  got := private.give_stars(p_uid, private.setting_int('star_lecture_stamp', 2), 'lecture', 'session:' || s.id::text);

  select count(*) into total from public.course_sessions where course_id = s.course_id;
  select count(*) into done
    from public.session_progress sp join public.course_sessions cs on cs.id = sp.session_id
   where sp.user_id = p_uid and cs.course_id = s.course_id and (sp.live or sp.replay_at is not null);
  if total > 0 and done * 100 >= total * private.setting_int('complete_percent', 90) then
    select * into cm from public.completions where user_id = p_uid and course_id = s.course_id;
    if not found then
      insert into public.completions (user_id, course_id, status, completed_on)
      values (p_uid, s.course_id, 'requested', private.kst_today()) returning * into cm;
    end if;
    -- 관리자가 취소한(rejected) 수료는 저절로 되살리지 않는다.
    if cm.status = 'requested' then
      perform private.approve_completion(cm.id, private.kst_today(), null);
      completed := true;
    end if;
  end if;
  return jsonb_build_object('stamped', n > 0, 'stars', got, 'completed', completed);
end $$;

-- ───────────────────────── 회원이 쓰는 함수 ─────────────────────────
-- "이 강의 들었어요" 올리기. 관리자가 확인하면 내 강의에 생긴다.
create function public.request_enrollment(p_course_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  if not exists (select 1 from public.courses where id = p_course_id and active) then raise exception 'NO_COURSE'; end if;
  insert into public.enrollments (user_id, course_id, status) values (uid, p_course_id, 'requested')
  on conflict (user_id, course_id) do nothing;
end $$;

create function public.cancel_enrollment(p_course_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  delete from public.enrollments where user_id = uid and course_id = p_course_id and status = 'requested';
end $$;

create function public.set_cert_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); v text := trim(coalesce(p_name, ''));
begin
  if char_length(v) = 0 then
    delete from public.cert_names where user_id = uid;
  else
    insert into public.cert_names (user_id, name) values (uid, left(v, 20))
    on conflict (user_id) do update set name = excluded.name, updated_at = now();
  end if;
end $$;

-- 내 강의 목록: 확인된 강의와 확인을 기다리는 강의, 회차를 얼마나 들었는지
create function public.get_my_courses() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'course_id', c.id, 'title', c.title, 'kind', c.kind, 'thumbnail_url', c.thumbnail_url, 'status', e.status,
      'total', (select count(*) from public.course_sessions cs where cs.course_id = c.id),
      'videos', (select count(*) from public.course_sessions cs where cs.course_id = c.id and cs.video_url is not null),
      'live', (select count(*) from public.session_progress sp join public.course_sessions cs on cs.id = sp.session_id
                where sp.user_id = uid and cs.course_id = c.id and sp.live),
      'replay', (select count(*) from public.session_progress sp join public.course_sessions cs on cs.id = sp.session_id
                  where sp.user_id = uid and cs.course_id = c.id and not sp.live and sp.replay_at is not null),
      'completed', exists (select 1 from public.completions cm where cm.user_id = uid and cm.course_id = c.id and cm.status = 'approved')
    ) order by e.created_at desc)
    from public.enrollments e join public.courses c on c.id = e.course_id
    where e.user_id = uid), '[]'::jsonb);
end $$;

-- 강의실 한 곳: 회차 목차, 다시보기 주소, 회차 안내 글, 내가 들은 표시. 확인된 수강생과 관리자만.
create function public.get_course_room(p_course_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member(); c public.courses;
begin
  select * into c from public.courses where id = p_course_id;
  if not found then raise exception 'NO_COURSE'; end if;
  if not private.is_enrolled(uid, c.id) and not private.is_admin() then raise exception 'NOT_ENROLLED'; end if;
  return jsonb_build_object(
    'course', jsonb_build_object('id', c.id, 'title', c.title, 'kind', c.kind),
    'enrolled', private.is_enrolled(uid, c.id),
    'replay_percent', private.setting_int('replay_percent', 60),
    'complete_percent', private.setting_int('complete_percent', 90),
    'completed', exists (select 1 from public.completions cm where cm.user_id = uid and cm.course_id = c.id and cm.status = 'approved'),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cs.id, 'no', cs.no, 'title', cs.title, 'video_url', cs.video_url, 'duration_min', cs.duration_min,
        'body', cs.body, 'live_on', cs.live_on,
        'live', coalesce(sp.live, false), 'replay_done', sp.replay_at is not null,
        'watched_seconds', coalesce(sp.watched_seconds, 0), 'need_seconds', private.need_seconds(cs.duration_min)
      ) order by cs.no)
      from public.course_sessions cs
      left join public.session_progress sp on sp.session_id = cs.id and sp.user_id = uid
      where cs.course_id = c.id), '[]'::jsonb));
end $$;

-- 다시보기를 재생한 시간을 쌓는다. 화면에서 15초쯤마다 부른다.
-- 실제로 흐른 시간보다 많이 쌓을 수는 없다. 기준 시간을 넘기면 다시보기로 인정되고 도장이 찍힌다.
create function public.watch_tick(p_session_id uuid, p_seconds int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_member();
  s public.course_sessions; sp public.session_progress;
  add int; need int; r jsonb := '{}'::jsonb;
begin
  select * into s from public.course_sessions where id = p_session_id;
  if not found then raise exception 'NO_COURSE'; end if;
  -- 수강생이 아닌 사람(둘러보는 관리자 등)의 시간은 쌓지 않는다.
  if not private.is_enrolled(uid, s.course_id) or s.video_url is null then
    return jsonb_build_object('ignored', true);
  end if;
  insert into public.session_progress (user_id, session_id) values (uid, s.id) on conflict do nothing;
  select * into sp from public.session_progress where user_id = uid and session_id = s.id for update;
  add := least(greatest(coalesce(p_seconds, 0), 0), 60,
               case when sp.last_tick_at is null then 20
                    else ceil(extract(epoch from now() - sp.last_tick_at))::int + 2 end);
  need := private.need_seconds(s.duration_min);
  update public.session_progress
     set watched_seconds = least(watched_seconds + add, 360000), last_tick_at = now()
   where user_id = uid and session_id = s.id
   returning * into sp;
  if sp.replay_at is null and need is not null and sp.watched_seconds >= need then
    update public.session_progress set replay_at = now() where user_id = uid and session_id = s.id returning * into sp;
    r := private.after_session_done(uid, s.id);
  end if;
  return r || jsonb_build_object(
    'watched_seconds', sp.watched_seconds, 'need_seconds', need, 'replay_done', sp.replay_at is not null,
    'balance', private.balance(uid));
end $$;

-- ───────────────────────── 관리자가 쓰는 함수 ─────────────────────────
create function public.admin_decide_enrollment(p_user_id uuid, p_course_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin();
begin
  if p_approve then
    update public.enrollments set status = 'approved', decided_at = now()
     where user_id = p_user_id and course_id = p_course_id and status = 'requested';
  else
    delete from public.enrollments where user_id = p_user_id and course_id = p_course_id and status = 'requested';
  end if;
  perform private.log(case when p_approve then 'enroll_approve' else 'enroll_reject' end, p_user_id::text, jsonb_build_object('course', p_course_id));
end $$;

create function public.admin_approve_all_enrollments() returns int
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin(); n int;
begin
  update public.enrollments set status = 'approved', decided_at = now() where status = 'requested';
  get diagnostics n = row_count;
  perform private.log('enroll_approve_all', '', jsonb_build_object('count', n));
  return n;
end $$;

-- 강의를 골라 수강생을 등록하거나 뺀다. 빼도 들은 기록과 도장은 남는다.
create function public.admin_set_enrollments(p_course_id uuid, p_user_ids uuid[], p_on boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin(); n int;
begin
  if not exists (select 1 from public.courses where id = p_course_id) then raise exception 'NO_COURSE'; end if;
  if p_on then
    insert into public.enrollments (user_id, course_id, status, decided_at)
    select u, p_course_id, 'approved', now() from unnest(p_user_ids) u
     where exists (select 1 from public.profiles where id = u)
    on conflict (user_id, course_id) do update set status = 'approved', decided_at = now()
      where public.enrollments.status <> 'approved';
  else
    delete from public.enrollments where course_id = p_course_id and user_id = any(p_user_ids);
  end if;
  get diagnostics n = row_count;
  perform private.log(case when p_on then 'enroll_set' else 'enroll_unset' end, p_course_id::text, jsonb_build_object('count', n));
  return n;
end $$;

-- 라이브 참여 체크. 체크하면 그 회차에 도장이 찍힌다. 수강생이 아니었으면 수강생으로도 등록한다.
-- 체크를 풀면, 다시보기로 인정된 적이 없는 회차의 도장은 지운다 (이미 받은 별은 그대로 둔다).
create function public.admin_set_live(p_session_id uuid, p_user_ids uuid[], p_on boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin(); s public.course_sessions; u uuid; n int := 0;
begin
  select * into s from public.course_sessions where id = p_session_id;
  if not found then raise exception 'NO_COURSE'; end if;
  foreach u in array p_user_ids loop
    if not exists (select 1 from public.profiles where id = u) then continue; end if;
    if p_on then
      insert into public.enrollments (user_id, course_id, status, decided_at) values (u, s.course_id, 'approved', now())
      on conflict (user_id, course_id) do update set status = 'approved', decided_at = now()
        where public.enrollments.status <> 'approved';
      insert into public.session_progress (user_id, session_id, live, live_at) values (u, s.id, true, now())
      on conflict (user_id, session_id) do update set live = true, live_at = now();
      perform private.after_session_done(u, s.id);
    else
      update public.session_progress set live = false, live_at = null where user_id = u and session_id = s.id;
      delete from public.lecture_stamps ls
       where ls.user_id = u and ls.course_id = s.course_id and ls.session_no = s.no
         and not exists (select 1 from public.session_progress sp
                          where sp.user_id = u and sp.session_id = s.id and sp.replay_at is not null);
    end if;
    n := n + 1;
  end loop;
  perform private.log(case when p_on then 'live_set' else 'live_unset' end, s.id::text, jsonb_build_object('count', n));
  return n;
end $$;

-- 한 강의의 수강 현황판: 회차 목록, 수강생마다 회차별 라이브·다시보기 표시, 수강생이 아닌 회원
create function public.admin_course_board(p_course_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := private.require_admin();
begin
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object('id', cs.id, 'no', cs.no, 'title', cs.title, 'video_url', cs.video_url,
        'duration_min', cs.duration_min, 'body', cs.body, 'live_on', cs.live_on,
        'need_seconds', private.need_seconds(cs.duration_min)) order by cs.no)
      from public.course_sessions cs where cs.course_id = p_course_id), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nickname', p.nickname,
        'completed', exists (select 1 from public.completions cm where cm.user_id = p.id and cm.course_id = p_course_id and cm.status = 'approved'),
        'progress', coalesce((
          select jsonb_object_agg(sp.session_id, jsonb_build_object('live', sp.live, 'replay', sp.replay_at is not null, 'watched_seconds', sp.watched_seconds))
            from public.session_progress sp join public.course_sessions cs on cs.id = sp.session_id
           where sp.user_id = p.id and cs.course_id = p_course_id), '{}'::jsonb)
      ) order by p.nickname)
      from public.enrollments e join public.profiles p on p.id = e.user_id
      where e.course_id = p_course_id and e.status = 'approved'), '[]'::jsonb),
    'others', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname) order by p.nickname)
      from public.profiles p
      where not exists (select 1 from public.enrollments e where e.user_id = p.id and e.course_id = p_course_id and e.status = 'approved')), '[]'::jsonb));
end $$;

-- 수료 취소 (잘못 나간 수료증을 거둔다). 기념품과 별은 그대로 둔다.
create function public.admin_revoke_completion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin();
begin
  update public.completions set status = 'rejected', decided_at = now(), decided_by = aid where id = p_id and status = 'approved';
  perform private.log('completion_revoke', p_id::text);
end $$;

revoke all on function
  public.request_enrollment(uuid), public.cancel_enrollment(uuid), public.set_cert_name(text), public.get_my_courses(),
  public.get_course_room(uuid), public.watch_tick(uuid, int), public.admin_decide_enrollment(uuid, uuid, boolean),
  public.admin_approve_all_enrollments(), public.admin_set_enrollments(uuid, uuid[], boolean),
  public.admin_set_live(uuid, uuid[], boolean), public.admin_course_board(uuid), public.admin_revoke_completion(uuid)
  from public, anon;
grant execute on function
  public.request_enrollment(uuid), public.cancel_enrollment(uuid), public.set_cert_name(text), public.get_my_courses(),
  public.get_course_room(uuid), public.watch_tick(uuid, int), public.admin_decide_enrollment(uuid, uuid, boolean),
  public.admin_approve_all_enrollments(), public.admin_set_enrollments(uuid, uuid[], boolean),
  public.admin_set_live(uuid, uuid[], boolean), public.admin_course_board(uuid), public.admin_revoke_completion(uuid)
  to authenticated;
revoke execute on function private.is_enrolled(uuid, uuid), private.need_seconds(int), private.after_session_done(uuid, uuid)
  from public, anon, authenticated;

-- ───────────────────────── 있던 함수 고치기 ─────────────────────────
-- 건물 정보의 "듣는 강의"는 확인된 수강만 센다. 월요일 요약에는 도장 신청 대신 수강 확인 대기를 넣는다.
do $do$
declare d text; d2 text;
begin
  select pg_get_functiondef('private.building_json(uuid, boolean)'::regprocedure) into d;
  d2 := replace(d, $a$e.course_id = c.id)$a$, $b$e.course_id = c.id and e.status = 'approved')$b$);
  if d2 = d then raise exception 'building_json: nothing replaced'; end if;
  execute d2;

  select pg_get_functiondef('public.admin_summary()'::regprocedure) into d;
  d2 := replace(d,
    $a$'pending_stamps', (select count(*) from public.lecture_stamps where status = 'requested'),$a$,
    $b$'pending_enrollments', (select count(*) from public.enrollments where status = 'requested'),$b$);
  if d2 = d then raise exception 'admin_summary: nothing replaced'; end if;
  execute d2;
end $do$;
