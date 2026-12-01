-- 전자책 책방 — Supabase SQL Editor 에 통째로 붙여넣고 Run 하세요. (여러 번 실행해도 안전합니다)
-- 표 이름은 모두 ebk_ 로 시작해서, 다른 앱과 같은 프로젝트를 써도 겹치지 않습니다.

create table if not exists ebk_libraries (
  id uuid primary key,
  name text not null default '',
  description text not null default '',
  hidden boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists ebk_books (
  id uuid primary key,
  library_id uuid references ebk_libraries(id) on delete set null,
  title text not null default '',
  author text not null default '',
  description text not null default '',
  cover text not null default '',
  pages jsonb not null default '[]',
  thumbs jsonb not null default '[]',
  page_w int not null default 0,
  page_h int not null default 0,
  hidden boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ebk_books_library_idx on ebk_books(library_id);
-- 공개 범위(0 = 전체, 1 이상 = 처음 그만큼만)와 구매·문의 링크
alter table ebk_books add column if not exists preview_pages int not null default 0;
alter table ebk_books add column if not exists link_url text not null default '';

create table if not exists ebk_settings (
  key text primary key,
  value jsonb not null default '{}'
);

-- 그림 올리기/지우기 "허가표": 관리자 비밀번호를 확인한 뒤에만 발급됩니다.
create table if not exists ebk_tickets (
  path text primary key,
  expires_at timestamptz not null
);

-- 표는 아무도 직접 못 읽고 못 씁니다. 아래 ebk_api 함수만 드나듭니다.
alter table ebk_libraries enable row level security;
alter table ebk_books enable row level security;
alter table ebk_settings enable row level security;
alter table ebk_tickets enable row level security;

create or replace function ebk_book_summary(b ebk_books) returns jsonb
language sql immutable set search_path = public as $$
  select (to_jsonb(b) - 'pages' - 'thumbs') || jsonb_build_object('page_count', jsonb_array_length(b.pages));
$$;
revoke all on function ebk_book_summary(ebk_books) from public;

-- 배열의 앞 n 개만 (미리보기 책은 공개한 쪽까지만 내보냄)
create or replace function ebk_head(arr jsonb, n int) returns jsonb
language sql immutable set search_path = public as $$
  select case when n > 0 and n < jsonb_array_length(arr)
    then (select coalesce(jsonb_agg(e order by o), '[]'::jsonb) from jsonb_array_elements(arr) with ordinality as x(e, o) where o <= n)
    else arr end;
$$;
revoke all on function ebk_head(jsonb, int) from public;

create or replace function ebk_api(p_action text, p_token text default '', p_payload jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_auth jsonb;
  v_hash text;
  v_fails int;
  v_id uuid;
  v_old jsonb;
  v_new jsonb;
  v_removed jsonb;
begin
  select value into v_auth from ebk_settings where key = 'auth';
  v_auth := coalesce(v_auth, '{}'::jsonb);
  v_hash := encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex');

  -- ── 누구나: 책장 보기 ──
  if p_action = 'state' then
    return jsonb_build_object(
      'settings', coalesce((select value from ebk_settings where key = 'site'), '{}'::jsonb),
      'libraries', coalesce((select jsonb_agg(to_jsonb(l) order by l.sort, l.created_at) from ebk_libraries l where not l.hidden), '[]'::jsonb),
      'books', coalesce((
        select jsonb_agg(ebk_book_summary(b) order by b.sort, b.created_at) from ebk_books b
        where not b.hidden
          and (b.library_id is null or exists (select 1 from ebk_libraries l where l.id = b.library_id and not l.hidden))
      ), '[]'::jsonb),
      'has_password', v_auth ? 'hash'
    );
  end if;

  -- ── 누구나: 책 한 권 (숨긴 책도 링크를 알면 열림) ──
  if p_action = 'book' then
    return (
      select jsonb_build_object(
        'book', to_jsonb(b) || jsonb_build_object(
          'page_count', jsonb_array_length(b.pages),
          'pages', ebk_head(b.pages, b.preview_pages),
          'thumbs', ebk_head(b.thumbs, b.preview_pages)),
        'library', (select jsonb_build_object('id', l.id, 'name', l.name) from ebk_libraries l where l.id = b.library_id and not l.hidden)
      )
      from ebk_books b where b.id = (p_payload->>'id')::uuid
    );
  end if;

  -- ── 관리자 비밀번호 처음 만들기 (아직 없을 때 한 번만) ──
  if p_action = 'setup' then
    if v_auth ? 'hash' then return jsonb_build_object('error', 'exists'); end if;
    if length(coalesce(p_token, '')) < 32 then return jsonb_build_object('error', 'bad'); end if;
    insert into ebk_settings(key, value) values ('auth', jsonb_build_object('hash', v_hash))
      on conflict (key) do update set value = excluded.value;
    return jsonb_build_object('ok', true);
  end if;

  -- ── 여기부터는 관리자만 ──
  if not (v_auth ? 'hash') then return jsonb_build_object('error', 'setup'); end if;
  if (v_auth->>'locked_until')::timestamptz > now() then return jsonb_build_object('error', 'locked'); end if;
  if v_auth->>'hash' <> v_hash then
    -- 10번 틀리면 5분 잠금
    v_fails := coalesce((v_auth->>'fails')::int, 0) + 1;
    update ebk_settings set value = case
        when v_fails >= 10 then value || jsonb_build_object('fails', 0, 'locked_until', now() + interval '5 minutes')
        else value || jsonb_build_object('fails', v_fails) end
      where key = 'auth';
    return jsonb_build_object('error', 'unauthorized');
  end if;
  if coalesce((v_auth->>'fails')::int, 0) > 0 then
    update ebk_settings set value = value || jsonb_build_object('fails', 0) where key = 'auth';
  end if;

  if p_action = 'login' then
    return jsonb_build_object('ok', true);

  elsif p_action = 'admin_state' then
    return jsonb_build_object(
      'settings', coalesce((select value from ebk_settings where key = 'site'), '{}'::jsonb),
      'libraries', coalesce((select jsonb_agg(to_jsonb(l) order by l.sort, l.created_at) from ebk_libraries l), '[]'::jsonb),
      'books', coalesce((select jsonb_agg(ebk_book_summary(b) order by b.sort, b.created_at) from ebk_books b), '[]'::jsonb)
    );

  elsif p_action = 'save_library' then
    v_id := (p_payload->>'id')::uuid;
    select to_jsonb(l) into v_old from ebk_libraries l where l.id = v_id;
    v_new := coalesce(v_old, jsonb_build_object(
        'name', '', 'description', '', 'hidden', false, 'created_at', now(),
        'sort', (select coalesce(max(sort), 0) + 1 from ebk_libraries)))
      || p_payload;
    insert into ebk_libraries select * from jsonb_populate_record(null::ebk_libraries, v_new)
      on conflict (id) do update set name = excluded.name, description = excluded.description, hidden = excluded.hidden, sort = excluded.sort;
    return jsonb_build_object('library', (select to_jsonb(l) from ebk_libraries l where l.id = v_id));

  elsif p_action = 'delete_library' then
    delete from ebk_libraries where id = (p_payload->>'id')::uuid;
    return jsonb_build_object('ok', true);

  elsif p_action = 'save_book' then
    v_id := (p_payload->>'id')::uuid;
    select to_jsonb(b) into v_old from ebk_books b where b.id = v_id;
    v_new := coalesce(v_old, jsonb_build_object(
        'library_id', null, 'title', '', 'author', '', 'description', '', 'cover', '',
        'pages', '[]'::jsonb, 'thumbs', '[]'::jsonb, 'page_w', 0, 'page_h', 0, 'hidden', false, 'created_at', now(),
        'preview_pages', 0, 'link_url', '',
        'sort', (select coalesce(max(sort), 0) + 1 from ebk_books)))
      || p_payload || jsonb_build_object('updated_at', now());
    insert into ebk_books select * from jsonb_populate_record(null::ebk_books, v_new)
      on conflict (id) do update set
        library_id = excluded.library_id, title = excluded.title, author = excluded.author, description = excluded.description,
        cover = excluded.cover, pages = excluded.pages, thumbs = excluded.thumbs, page_w = excluded.page_w, page_h = excluded.page_h,
        hidden = excluded.hidden, sort = excluded.sort, updated_at = excluded.updated_at,
        preview_pages = excluded.preview_pages, link_url = excluded.link_url;
    -- 파일을 바꿨다면 더 이상 안 쓰는 그림 경로를 돌려줍니다 (앱이 지움)
    select coalesce(jsonb_agg(x.p), '[]'::jsonb) into v_removed from (
      select jsonb_array_elements_text(coalesce(v_old->'pages', '[]'::jsonb) || coalesce(v_old->'thumbs', '[]'::jsonb) || jsonb_build_array(coalesce(v_old->>'cover', ''))) as p
      except
      select jsonb_array_elements_text((v_new->'pages') || (v_new->'thumbs') || jsonb_build_array(coalesce(v_new->>'cover', '')))
    ) x where x.p <> '';
    return jsonb_build_object('book', (select ebk_book_summary(b) from ebk_books b where b.id = v_id), 'removed', v_removed);

  elsif p_action = 'delete_book' then
    v_id := (p_payload->>'id')::uuid;
    select to_jsonb(b) into v_old from ebk_books b where b.id = v_id;
    delete from ebk_books where id = v_id;
    select coalesce(jsonb_agg(x.p), '[]'::jsonb) into v_removed from (
      select jsonb_array_elements_text(coalesce(v_old->'pages', '[]'::jsonb) || coalesce(v_old->'thumbs', '[]'::jsonb) || jsonb_build_array(coalesce(v_old->>'cover', ''))) as p
    ) x where x.p <> '';
    return jsonb_build_object('removed', v_removed);

  elsif p_action = 'reorder' then
    if p_payload->>'kind' = 'libraries' then
      update ebk_libraries l set sort = o.n from jsonb_array_elements_text(p_payload->'ids') with ordinality as o(id, n) where l.id = o.id::uuid;
    else
      update ebk_books b set sort = o.n from jsonb_array_elements_text(p_payload->'ids') with ordinality as o(id, n) where b.id = o.id::uuid;
    end if;
    return jsonb_build_object('ok', true);

  elsif p_action = 'save_settings' then
    insert into ebk_settings(key, value) values ('site', jsonb_build_object('site_name', p_payload->>'site_name', 'tagline', p_payload->>'tagline'))
      on conflict (key) do update set value = excluded.value;
    return jsonb_build_object('settings', (select value from ebk_settings where key = 'site'));

  elsif p_action = 'set_password' then
    if length(coalesce(p_payload->>'token', '')) < 32 then return jsonb_build_object('error', 'bad'); end if;
    update ebk_settings set value = jsonb_build_object('hash', encode(sha256(convert_to(p_payload->>'token', 'utf8')), 'hex')) where key = 'auth';
    return jsonb_build_object('ok', true);

  elsif p_action = 'tickets' then
    delete from ebk_tickets where expires_at < now();
    insert into ebk_tickets(path, expires_at)
      select p, now() + interval '2 hours' from jsonb_array_elements_text(coalesce(p_payload->'paths', '[]'::jsonb)) as p
      where p ~ '^books/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
      on conflict (path) do update set expires_at = excluded.expires_at;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('error', 'unknown action');
end;
$$;

revoke all on function ebk_api(text, text, jsonb) from public;
grant execute on function ebk_api(text, text, jsonb) to anon, authenticated;

-- ── 그림 보관함 (Storage) ──
-- 읽기는 누구나(공개 버킷), 올리기·지우기는 허가표가 있는 경로만.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks', 'ebooks', true, 15728640, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create or replace function ebk_ticket_ok(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_bucket = 'ebooks' and exists (select 1 from ebk_tickets t where t.path = p_name and t.expires_at > now());
$$;
revoke all on function ebk_ticket_ok(text, text) from public;
grant execute on function ebk_ticket_ok(text, text) to anon, authenticated;

drop policy if exists ebk_files_insert on storage.objects;
drop policy if exists ebk_files_select on storage.objects;
drop policy if exists ebk_files_update on storage.objects;
drop policy if exists ebk_files_delete on storage.objects;
create policy ebk_files_insert on storage.objects for insert to anon, authenticated with check (ebk_ticket_ok(bucket_id, name));
create policy ebk_files_select on storage.objects for select to anon, authenticated using (ebk_ticket_ok(bucket_id, name));
create policy ebk_files_update on storage.objects for update to anon, authenticated using (ebk_ticket_ok(bucket_id, name)) with check (ebk_ticket_ok(bucket_id, name));
create policy ebk_files_delete on storage.objects for delete to anon, authenticated using (ebk_ticket_ok(bucket_id, name));
