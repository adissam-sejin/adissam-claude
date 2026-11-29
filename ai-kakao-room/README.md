# 💬 AI 카톡방 — AI 팀원끼리 대화하며 콘텐츠를 만들고 발행하는 단톡방

대표님(나)이 카톡방에 한 줄 지시하면, AI 팀원 5명이 **서로 @멘션하며 대화**해서
작성 → 검수(반려·재작성) → 카드뉴스 디자인 → **대표 승인 요청** → 발행까지 진행합니다.

| 팀원 | 하는 일 |
|---|---|
| 🧑‍💼 오팀장 (PM) | 대표 지시를 이해하고 플랫폼별로 업무를 쪼개 배분, 채팅으로 승인/수정 지시도 처리 |
| ✍️ 김작가 | 네이버·티스토리·인스타·스레드 각 규칙에 맞춘 원고 작성 (실시간 타이핑으로 보임) |
| 🔍 이검수 | 분량·톤·금지어·과장표현·맞춤법 검수, 80점 미만이면 김작가에게 반려 (최대 2회) |
| 🎨 박디자 | 인스타 카드뉴스 4~6장 문구 작성 → **실제 이미지(1080×1350 JPG) 자동 생성** |
| 🚀 발행봇 | 대표 승인 후 발행. 스레드·인스타는 공식 API로 자동, 네이버·티스토리는 복사→붙여넣기 안내 |

화면 구성: `📋 발행 목록` / `👑 대표 할 일(배지)` / 플랫폼 빠른요청 / 상태(검수중·승인대기·승인완료·발행완료)·플랫폼별 필터와 개수.
PC는 좌우 분할, 모바일은 하단 탭(카톡방 · 발행 목록 · 대표 할 일).

## 연결되는 것들

| 연결 | 방식 | 필요한 것 |
|---|---|---|
| Claude AI | Anthropic API (스트리밍, 구조화 출력) | `ANTHROPIC_API_KEY` |
| 저장소 | Supabase Postgres (없으면 로컬 파일) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| 스레드 | Meta Threads API — **승인 즉시 자동 발행** | `THREADS_ACCESS_TOKEN`, `THREADS_USER_ID` |
| 인스타 | Instagram API — **카드뉴스 캐러셀 자동 발행** | `IG_ACCESS_TOKEN`, `IG_USER_ID` |
| 카카오톡 | "나에게 보내기"로 승인요청·발행완료 알림 | `KAKAO_REST_API_KEY` + 앱에서 카카오 로그인 1회 |
| Make/Zapier/n8n | 발행 시 글 데이터를 웹훅으로 전송 | `PUBLISH_WEBHOOK_URL` |
| 네이버 블로그 | 공식 글쓰기 API **2020년 종료** → 복사 + 글쓰기 열기 + "발행했어요" | 없음 |
| 티스토리 | Open API **2024년 종료** → 위와 동일 | 없음 |

> 키가 하나도 없어도 **데모 모드**로 전체 흐름(대화·검수 반려·카드뉴스·승인)을 체험할 수 있어요.

## 1) 내 컴퓨터에서 실행

```bash
cd ai-kakao-room
npm install
cp .env.example .env.local   # ANTHROPIC_API_KEY 만 넣어도 실제 AI로 동작
npm run dev                  # http://localhost:3000
```

## 2) 인터넷에 배포 (Vercel + Supabase, 둘 다 무료 플랜 가능)

1. **Supabase** (supabase.com) → New project → SQL Editor 에 `supabase/schema.sql` 붙여넣고 Run
   → Project Settings → API 에서 `Project URL`, `service_role` 키 복사
2. **Vercel** (vercel.com) → Add New Project → 이 GitHub 저장소 선택 → **Root Directory: `ai-kakao-room`**
3. Environment Variables 에 최소 `ANTHROPIC_API_KEY`, `APP_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` 입력 → Deploy
4. 배포 주소로 접속 → 비밀번호 입력 → ⚙️ 설정에서 브랜드 정보 입력 → 카톡방에 지시!

## 3) 플랫폼 연결 가이드

### 스레드 (자동 발행)
1. developers.facebook.com → 앱 만들기 → 사용 사례 "Threads API 액세스" 선택
2. 권한 `threads_basic`, `threads_content_publish` 추가, 내 스레드 계정을 테스터로 등록·수락
3. 앱 대시보드의 **사용자 토큰 생성기**로 토큰 발급(장기 토큰 60일) → `THREADS_ACCESS_TOKEN`
4. `THREADS_USER_ID` 는 비워두면 `me` 로 동작 (24시간 250개 제한)

### 인스타그램 (카드뉴스 자동 발행)
1. 인스타 계정을 **프로페셔널(비즈니스/크리에이터)** 으로 전환
2. developers.facebook.com → 앱 → "Instagram API (Instagram 로그인)" 추가 → 권한 `instagram_business_basic`, `instagram_business_content_publish`
3. 토큰 생성 → `IG_ACCESS_TOKEN`, 계정 ID → `IG_USER_ID`
   (Facebook 페이지 연동 방식이면 `IG_API_HOST=graph.facebook.com`)
4. 인스타는 이미지를 **공개 URL**로 가져가므로 배포 후에만 동작합니다(`/api/card/...` 가 자동 생성 JPG를 제공).

### 카카오톡 알림
1. developers.kakao.com → 내 애플리케이션 → 앱 추가 → **REST API 키** → `KAKAO_REST_API_KEY`
2. 카카오 로그인 활성화 → Redirect URI 에 `https://내배포주소/api/kakao/callback` 등록
3. 동의항목에서 **카카오톡 메시지 전송(talk_message)** 선택 동의로 설정
4. 플랫폼 → Web 사이트 도메인에 배포 주소 등록
5. 앱 ⚙️ 설정 → **💛 카카오 연결** → 로그인 → **🔔 테스트 알림**
   → 이제 승인 요청이 오면 내 카톡 "나와의 채팅"으로 알림이 옵니다.

### 네이버·티스토리 (반자동)
승인하면 `👑 대표 할 일`에 "직접 올려야 하는 글"로 뜹니다 → `본문 복사` → `글쓰기 열기` → 붙여넣기 → `🚀 발행했어요`.
완전 자동화를 원하면 Make/Zapier 시나리오를 만들고 `PUBLISH_WEBHOOK_URL` 에 넣으세요. 발행 시 아래 JSON이 전송되고, 응답에 `{"url": "..."}` 를 주면 발행완료로 기록됩니다.

```json
{ "event": "publish", "platform": "naver", "id": "...", "title": "...", "content": "...",
  "hashtags": ["#..."], "full_text": "...", "slides": [...], "card_images": ["https://.../api/card/<id>/0"] }
```

## 사용 팁
- "크리스마스 이벤트 네이버랑 인스타 글 써줘" → 오팀장이 플랫폼별로 배분
- "인스타 글 좀 더 짧게 고쳐줘" → 해당 글 수정 지시
- "다 승인해" → 승인대기 글을 채팅으로 승인
- 우측 상단 **자동진행** 스위치를 끄면 AI들이 멈춥니다.
- 비용: 기본 모델은 `claude-opus-5-5` 입니다. 글 1건당 Claude 호출 3~5번. 줄이려면 `CLAUDE_MODEL=claude-sonnet-5-5`.

## 구조
```
app/api/step      에이전트 1턴 실행(NDJSON 스트리밍) — 브라우저가 idle 까지 반복 호출
app/api/card      카드뉴스 이미지 생성(JPG)
lib/engine.ts     작업 흐름(상태 머신): 대표메시지 → 작성 → 검수 → 디자인 → 승인대기 → 발행
lib/agents.ts     팀원 페르소나·프롬프트·JSON 스키마·데모 응답
lib/publish.ts    스레드/인스타/웹훅 발행
lib/kakao.ts      카카오 나에게 보내기
lib/store.ts      Supabase / 파일 저장소
```
