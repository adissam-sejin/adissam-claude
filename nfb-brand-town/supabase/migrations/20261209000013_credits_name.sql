-- 강의 회차를 들으면 받는 것을 "학점"이라고 부른다 (운영자 결정, 2026-12-09).
-- 매주 기록 목표를 채워 받는 "도장"과 구분하고, 나중에 학점만 회비로 낼 수 있게 하려는 것이다.
-- 표와 함수 이름(lecture_stamps 등)은 그대로 두고, 화면에 보이는 이름만 바꾼다.
update public.settings set label = '학점 1점에 주는 별 (강의 한 회차를 들을 때)' where key = 'star_lecture_stamp';
update public.settings set label = '다시보기로 인정하는 재생 시간 (강의 길이의 %) — 넘기면 학점 1점' where key = 'replay_percent';

-- 칠판에 "지금 듣는 강의"를 적으려고, 건물 정보의 강의마다 회차 수·수료 여부·수강 확인된 때를 함께 준다.
do $do$
declare d text; d2 text;
begin
  select pg_get_functiondef('private.building_json(uuid, boolean)'::regprocedure) into d;
  d2 := replace(d,
    $a$'course_id', c.id, 'title', c.title, 'kind', c.kind, 'session_count', c.session_count,$a$,
    $b$'course_id', c.id, 'title', c.title, 'kind', c.kind, 'session_count', c.session_count,
        'total', (select count(*) from public.course_sessions cs where cs.course_id = c.id),
        'completed', exists (select 1 from public.completions cm2 where cm2.user_id = p_uid and cm2.course_id = c.id and cm2.status = 'approved'),
        'enrolled_at', (select e2.created_at from public.enrollments e2 where e2.user_id = p_uid and e2.course_id = c.id and e2.status = 'approved'),$b$);
  if d2 = d then raise exception 'building_json: nothing replaced'; end if;
  execute d2;
end $do$;
