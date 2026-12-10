-- 회원 이용 기간 (운영자 결정, 2026-12-10)
--  · 관리자가 회원마다 "언제까지 쓸 수 있는지"를 정한다. 정하지 않은 회원은 기간 제한이 없다.
--  · 기간이 끝나도 건물과 기록은 그대로 남고 마을에서도 똑같이 보인다. 새 활동만 멈춘다
--    (기록 남기기, 다시보기, 별마트, 꾸미기, 소식·방명록·응원, 수강 올리기).
--  · 관리자는 기간과 상관없이 쓴다.
--  · 회비 결제는 여기서 받지 않는다. 받은 뒤에 관리자가 기간을 늘려 준다.

-- 이용 기간은 본인과 관리자만 본다.
create table public.memberships (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  until_on date not null,
  updated_at timestamptz not null default now()
);
alter table public.memberships enable row level security;
grant select on public.memberships to authenticated;
create policy "own or admin" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

insert into public.settings (key, value, label) values
  ('join_days', '0', '새로 가입한 회원에게 주는 이용 기간 (일). 0이면 기간 제한 없이 시작')
on conflict (key) do nothing;

create function private.is_expired(p_uid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.user_id
     where m.user_id = p_uid and p.role <> 'admin' and m.until_on < private.kst_today())
$$;

-- 이용 기간 안에 있는 회원만 할 수 있는 일에 쓴다.
create function private.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  if private.is_expired(uid) then raise exception 'EXPIRED'; end if;
  return uid;
end $$;

-- 가입할 때: 설정에 날짜 수가 적혀 있으면 그만큼 이용 기간을 준다.
create function private.start_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int := private.setting_int('join_days', 0);
begin
  if new.role = 'member' and n > 0 then
    insert into public.memberships (user_id, until_on) values (new.id, private.kst_today() + n)
    on conflict (user_id) do nothing;
  end if;
  return new;
end $$;
create trigger profiles_start_membership after insert on public.profiles
  for each row execute function private.start_membership();

-- 관리자: 이용 기간을 날짜로 정한다. 날짜를 비우면 기간 제한을 없앤다.
create function public.admin_set_member_until(p_user_ids uuid[], p_until date) returns int
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin(); n int;
begin
  if p_until is null then
    delete from public.memberships where user_id = any(p_user_ids);
  else
    insert into public.memberships (user_id, until_on)
    select p.id, p_until from public.profiles p where p.id = any(p_user_ids)
    on conflict (user_id) do update set until_on = excluded.until_on, updated_at = now();
  end if;
  get diagnostics n = row_count;
  perform private.log('member_until', '', jsonb_build_object('count', n, 'until', p_until));
  return n;
end $$;

-- 관리자: 이용 기간을 달 수만큼 늘린다. 남은 기간이 있으면 그 뒤에 이어 붙이고,
-- 이미 끝났거나 기간이 없던 회원은 오늘부터 센다.
create function public.admin_extend_members(p_user_ids uuid[], p_months int) returns int
language plpgsql security definer set search_path = '' as $$
declare aid uuid := private.require_admin(); n int; d date := private.kst_today();
begin
  if p_months is null or p_months < 1 or p_months > 36 then raise exception 'TOO_MANY'; end if;
  insert into public.memberships (user_id, until_on)
  select p.id, (d + make_interval(months => p_months))::date from public.profiles p where p.id = any(p_user_ids)
  on conflict (user_id) do update
    set until_on = (greatest(public.memberships.until_on, d) + make_interval(months => p_months))::date, updated_at = now();
  get diagnostics n = row_count;
  perform private.log('member_extend', '', jsonb_build_object('count', n, 'months', p_months));
  return n;
end $$;

revoke all on function public.admin_set_member_until(uuid[], date), public.admin_extend_members(uuid[], int) from public, anon;
grant execute on function public.admin_set_member_until(uuid[], date), public.admin_extend_members(uuid[], int) to authenticated;
revoke execute on function private.is_expired(uuid), private.start_membership() from public, anon, authenticated;
grant execute on function private.require_active() to authenticated;

-- 있던 함수 고치기
do $do$
declare f record; d text; d2 text; n int := 0;
begin
  -- 새 활동을 하는 함수들은 이용 기간 안에 있는 회원만 쓸 수 있게 한다.
  for f in
    select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.proname in (
       'add_record', 'add_channel_floor', 'buy_item', 'place_item', 'paint_wall', 'add_reading', 'add_taste',
       'post_news', 'cheer', 'add_plaza_note', 'request_enrollment', 'request_completion', 'save_my_book',
       'get_course_room', 'watch_tick')
  loop
    d := pg_get_functiondef(f.oid);
    d2 := replace(d, 'private.require_member()', 'private.require_active()');
    if d2 = d then raise exception 'require_member not found in %', f.oid::regprocedure; end if;
    execute d2;
    n := n + 1;
  end loop;
  if n <> 15 then raise exception 'expected 15 functions, patched %', n; end if;

  -- 오늘 화면: 내 이용 기간과 끝났는지 여부
  d := pg_get_functiondef('public.get_today()'::regprocedure);
  d2 := replace(d, $a$'today', private.kst_today(),$a$,
    $b$'today', private.kst_today(),
    'member_until', (select m.until_on from public.memberships m where m.user_id = uid),
    'expired', private.is_expired(uid),$b$);
  if d2 = d then raise exception 'get_today: nothing replaced'; end if;
  execute d2;

  -- 회원 목록: 이용 기간
  d := pg_get_functiondef('public.admin_members()'::regprocedure);
  d2 := replace(d, $a$'balance', private.balance(p.id)$a$,
    $b$'balance', private.balance(p.id),
      'member_until', (select m.until_on from public.memberships m where m.user_id = p.id)$b$);
  if d2 = d then raise exception 'admin_members: nothing replaced'; end if;
  execute d2;

  -- 월요일 요약: 기간이 끝난 회원, 7일 안에 끝나는 회원
  d := pg_get_functiondef('public.admin_summary()'::regprocedure);
  d2 := replace(d, $a$'news_waiting',$a$,
    $b$'expired_members', (select count(*) from public.memberships m join public.profiles p on p.id = m.user_id
                          where p.role <> 'admin' and m.until_on < private.kst_today()),
    'expiring_members', (select count(*) from public.memberships m join public.profiles p on p.id = m.user_id
                           where p.role <> 'admin' and m.until_on between private.kst_today() and private.kst_today() + 7),
    'news_waiting',$b$);
  if d2 = d then raise exception 'admin_summary: nothing replaced'; end if;
  execute d2;
end $do$;
