-- 강의 층은 수료 뱃지로만 꾸민다 · 수료증 디자인을 관리자가 바꾼다 (운영자 결정, 2026-12-09)
--  · 강의마다 뱃지 그림을 올린다. 수료하면 그 뱃지가 2층 강의실 벽에 저절로 걸린다.
--  · 강의 층에는 별로 산 물건을 놓지 않는다. 수료했다고 물건(기념품)을 주던 것도 없앤다.
--  · 수료증의 배경 그림·색·문구를 관리 화면에서 바꾼다.

alter table public.courses add column badge_url text check (badge_url is null or char_length(badge_url) <= 300);

-- 사이트 꾸밈 설정 (숫자가 아닌 것들). 지금은 수료증 디자인 하나.
create table public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
grant select, insert, update on public.app_config to authenticated;
create policy "members read" on public.app_config for select to authenticated using ((select private.is_member()));
create policy "admin write"  on public.app_config for all    to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
insert into public.app_config (key, value) values ('certificate', '{}'::jsonb);

-- 관리자는 뱃지 그림(badges)과 수료증 배경(certs)을 올리고 지울 수 있다.
create policy "shared: admin design upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'shared' and (storage.foldername(name))[1] in ('badges', 'certs') and (select private.is_admin()));
create policy "shared: admin design delete" on storage.objects for delete to authenticated
  using (bucket_id = 'shared' and (storage.foldername(name))[1] in ('badges', 'certs') and (select private.is_admin()));

-- 수료 확정: 별만 준다. (뱃지는 따로 줄 것 없이, 수료한 강의의 뱃지 그림을 강의실에 보여 준다.)
create or replace function private.approve_completion(p_id uuid, p_completed_on date, p_admin uuid) returns void
language plpgsql set search_path = '' as $$
declare cm public.completions;
begin
  select * into cm from public.completions where id = p_id for update;
  if not found then raise exception 'NO_REQUEST'; end if;
  update public.completions
     set status = 'approved', completed_on = coalesce(p_completed_on, completed_on, private.kst_today()),
         decided_at = now(), decided_by = p_admin
   where id = p_id;
  perform private.give_stars(cm.user_id, private.setting_int('star_completion', 5), 'completion', cm.course_id::text);
end $$;

-- 물건 놓기: 강의 층에는 놓을 수 없다.
create or replace function public.place_item(p_inventory_id uuid, p_floor_id uuid, p_slot_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_member();
  v_slot text; v_kind text; v_floor text; k text := left(p_slot_key, 1);
begin
  select i.slot, i.kind into v_slot, v_kind
    from public.inventory v join public.items i on i.id = v.item_id
   where v.id = p_inventory_id and v.user_id = uid;
  if not found then raise exception 'NOT_YOURS'; end if;
  if v_kind <> 'object' then raise exception 'NOT_PLACEABLE'; end if;
  select kind into v_floor from public.floors where id = p_floor_id and user_id = uid;
  if not found then raise exception 'NOT_YOURS'; end if;
  if v_floor = 'classroom'
     or p_slot_key !~ '^[fwt][1-9]$'
     or (v_slot = 'floor' and k <> 'f')
     or (v_slot = 'wall' and k <> 'w')
     or (v_slot = 'table' and k not in ('t', 'f')) then
    raise exception 'WRONG_SLOT';
  end if;
  delete from public.placements where floor_id = p_floor_id and slot_key = p_slot_key;
  delete from public.placements where inventory_id = p_inventory_id;
  insert into public.placements (inventory_id, user_id, floor_id, slot_key)
  values (p_inventory_id, uid, p_floor_id, p_slot_key);
end $$;

-- 강의 층에 놓여 있던 물건은 보관함으로 돌려보낸다 (물건은 그대로 가지고 있다).
delete from public.placements p using public.floors f where f.id = p.floor_id and f.kind = 'classroom';

-- 건물 정보의 수료 목록에 뱃지 그림을 함께 준다.
do $do$
declare d text; d2 text;
begin
  select pg_get_functiondef('private.building_json(uuid, boolean)'::regprocedure) into d;
  d2 := replace(d, $a$'status', cm.status,$a$, $b$'status', cm.status, 'badge_url', c.badge_url,$b$);
  if d2 = d then raise exception 'building_json: nothing replaced'; end if;
  execute d2;
end $do$;
