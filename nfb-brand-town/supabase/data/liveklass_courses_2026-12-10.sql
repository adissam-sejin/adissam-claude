-- 2026-12-10 에 라이브클래스 목록(146개)과 다시 맞춘 내용.
--  · 새로 생긴 강의 2개를 '숨김'으로 넣었다.
--  · 전체 146개의 썸네일(thumbnail_url), 강의 페이지 주소(product_url, 공개 상품 132개만), 순서(sort)를 라이브클래스 기준으로 채웠다.
--    (이 값들은 커넥터로 조회해서 실제 데이터베이스에 직접 넣었고, 여기에는 새 강의 2개만 적어 둔다.)
--  · 이름이 바뀌거나 없어진 강의는 없었다.
insert into public.courses (liveklass_seq, title, kind, session_count, active, sort, thumbnail_url, product_url) values
  ('326144', $t$캔바+AI로 완성하는 강사 브랜딩 디자인 6주 스터디$t$, 'course', 1, false, 1,
   'https://cdn.liveklass.com/course/01a20d5deabe71c89c6120bf2cf8964e.png', 'https://adi.liveklass.com/classes/326144'),
  ('325393', $t$AI ART로 나를 표현하고, 공동전시회도 하는 AI 이미지 스터디 2기$t$, 'course', 1, false, 2,
   'https://cdn.liveklass.com/course/01a1e5f6c69a76e0bab6694860bc9be8.png', 'https://adi.liveklass.com/classes/325393')
on conflict (liveklass_seq) do nothing;
