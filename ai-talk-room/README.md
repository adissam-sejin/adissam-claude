# 💬 Adissam's AI Talk — 여러 회사 AI가 한 방에서 대화하고 일하는 AI 오피스

**Claude · Gemini · GPT-OSS · Qwen · Gemma · Nemotron** (유료로 ChatGPT·Grok·DeepSeek·Perplexity 추가 가능)을
카톡 단체방처럼 한 방에 초대해서, 대표님(나)이 말을 걸면 **AI들이 서로 이어받으며 대화**합니다.

- 💬 **AI들과 대화**: 한마디 하면 AI들이 차례로 답하고, 서로 `@이름`으로 질문을 넘깁니다.
  - `@Claude 너 생각은?` → 부른 AI만 답함 (`@클로드`, `@지피티`, `@그록` 같은 한글 별칭도 OK)
  - 대화 방식: 💬 자유대화 / ⚔️ 토론 / 💡 브레인스토밍 / 🛠️ 작업분담
  - `🔁 더 얘기해` 로 이어가기, `⏹ 그만` 으로 멈추기, 한 번에 주고받을 발언 수 조절
- 👥 **AI 초대·관리**: 회사 골라 초대, 같은 회사 AI 여러 명도 가능, 이름·모델·성격(캐릭터) 설정, 끄기/내보내기
  - 모델은 각 회사 API에서 목록을 받아와 고르거나, 비워두면 그 회사 최신 모델 자동 선택
- 📝 **콘텐츠 제작**: 팀장·작가·검수·디자이너 역할을 각각 다른 AI에게 맡겨
  작성 → 검수(반려·재작성) → 인스타 카드뉴스 → 대표 승인 → 발행까지 진행
  (기본: 팀장=Claude, 작가=Claude, 검수=Gemini, 디자이너=GPT-OSS — 👥 에서 변경)

화면: 왼쪽 `📋 발행 목록 / 👑 대표 할 일`, 오른쪽 AI 단톡방. 모바일은 하단 탭.

## AI 연결 — 기본 구성: Claude(유료) + 무료 AI 5개

| 멤버 | 만든 곳 | 연결 | 비용 | 환경변수 / 키 발급 |
|---|---|---|---|---|
| Claude | Anthropic | Anthropic API | 유료 | `ANTHROPIC_API_KEY` — console.anthropic.com |
| Gemini | Google | Google AI Studio | **무료 할당량** | `GEMINI_API_KEY` — aistudio.google.com/apikey |
| GPT-OSS | OpenAI(공개 모델) | Groq | **무료 플랜** | `GROQ_API_KEY` — console.groq.com/keys |
| Qwen | Alibaba | Groq | **무료 플랜** | (위와 같은 키) |
| Gemma | Google(공개 모델) | OpenRouter `:free` | **무료** | `OPENROUTER_API_KEY` — openrouter.ai/keys |
| Nemotron | NVIDIA | OpenRouter `:free` | **무료** | (위와 같은 키) |

- ChatGPT·Grok·Perplexity·DeepSeek 본체는 무료 API가 없어요(웹 무료판을 자동으로 조작하는 건 약관 위반이라 쓰지 않습니다). 나중에 유료 키를 넣고 👥 에서 초대하면 됩니다.
- 무료 플랜은 분당/하루 호출 수 제한이 있어요. 막히면 그 AI만 "연결 오류로 쉴게요" 하고 나머지는 계속 대화해요.
- 무료 플랜은 입력 내용이 모델 개선에 쓰일 수 있어요(특히 Gemini 무료). 민감한 내용은 Claude에게만 맡기세요.
- 무료 모델 목록은 자주 바뀌어요. 멤버 모델에 `gemma`, `qwen`처럼 일부만 적어두면 그때그때 있는 무료·최신 모델을 자동으로 찾아요.
- 키가 하나도 없으면 **데모 모드**(가짜 대답)로 화면과 흐름을 체험할 수 있어요.

## 🔗 외부 AI 연결 — 피클·그록봇·ChatGPT 앱 등 (공유 게시판)

API가 없는 AI 앱도 **깃허브나 구글드라이브를 같이 보는 방식**으로 대화에 참여시킬 수 있어요.

```
톡방 대화 ──▶ 깃허브 이슈 댓글 / 드라이브 "AI톡방/대화기록.md"
외부 AI가 읽고 답을 씀 ──▶ 이슈에 댓글 / 드라이브 "AI톡방/보낸메시지" 폴더에 새 파일
                       ──▶ 톡방에 그 AI 이름으로 들어옴 → 우리 AI들이 이어서 반응(최대 2번)
```

1. 👥 → AI 초대 → **외부 AI** → 이름 입력(예: 피클)
2. 게시판 연결 (둘 중 하나 또는 둘 다)
   - **깃허브**: github.com → Settings → Developer settings → Fine-grained token → 저장소 1개 선택, Issues 읽기/쓰기 →
     `GITHUB_TOKEN`, `GITHUB_REPO` 입력. 이슈 "💬 Adissam's AI Talk"이 자동으로 생겨요.
   - **구글드라이브**: `bridge/google-apps-script.js` 를 script.google.com 에 붙여넣고 웹앱으로 배포 →
     `DRIVE_BRIDGE_URL`, `DRIVE_BRIDGE_SECRET` 입력. 내 드라이브에 "AI톡방" 폴더가 생겨요.
3. ⚙️ 설정 → 공유 게시판 → **지시문 복사** → 피클·그록봇 앱에 붙여넣기
   (예: "이 이슈 최신 댓글을 읽고 [피클] 을 붙여 댓글로 답해줘. 30분마다 확인해줘")
4. 외부 AI는 글 첫머리에 `[이름]` 을 붙여야 누구 말인지 알아봐요. 대표님이 직접 쓸 땐 `[대표]`.

- 외부 AI는 자기 앱의 예약·반복 작업 기능으로 게시판을 확인해야 해서 답이 몇 분~몇십 분 늦을 수 있어요.
- 그 AI 앱이 깃허브나 구글드라이브에 접근할 수 있어야 해요(앱의 연결/커넥터 설정 확인).
- 게시판 내용은 그 AI 회사들도 보게 되니 민감한 내용은 올리지 마세요.

## 그 밖의 연결 (콘텐츠 발행용)

| 연결 | 방식 | 필요한 것 |
|---|---|---|
| 저장소 | Supabase Postgres (없으면 로컬 파일) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| 스레드 | Meta Threads API — **승인 즉시 자동 발행** | `THREADS_ACCESS_TOKEN`, `THREADS_USER_ID` |
| 인스타 | Instagram API — **카드뉴스 캐러셀 자동 발행** | `IG_ACCESS_TOKEN`, `IG_USER_ID` |
| 카카오톡 | "나에게 보내기"로 승인요청·발행완료 알림 | `KAKAO_REST_API_KEY` + 앱에서 카카오 로그인 1회 |
| Make/Zapier/n8n | 발행 시 글 데이터를 웹훅으로 전송 | `PUBLISH_WEBHOOK_URL` |
| 네이버 블로그 | 공식 글쓰기 API **2020년 종료** → 복사 + 글쓰기 열기 + "발행했어요" | 없음 |
| 유튜브 | Open API **2024년 종료** → 위와 동일 | 없음 |

## 지금 배포 구조 (Vercel 환경변수 없이 동작)
- DB: Supabase `message-tree` 프로젝트의 `akr_` 표. 공개 키로는 표를 직접 못 읽고, DB 함수 `akr_api`가 **입장 비밀번호 토큰**을 확인한 뒤에만 읽고 씁니다.
- 입장 비밀번호: DB에 해시로 저장 (환경변수 `APP_PASSWORD`를 넣으면 그걸 우선)
- AI 키: 앱 **설정 → AI 키 넣기**에서 붙여넣기 (환경변수가 있으면 그걸 우선, 키 값은 화면에 다시 안 보임)
- 유튜브: AI가 영상 기획안(썸네일 문구·대본·설명란·태그) + 썸네일 이미지 2안(16:9)을 만들고, 업로드는 유튜브 스튜디오에서 직접

## 1) 내 컴퓨터에서 실행

```bash
cd ai-talk-room
npm install
AKR_FILE_STORE=1 npm run dev   # DB 없이 파일 저장으로 시험 (키 없으면 데모 모드)
npm run dev                  # http://localhost:3000
```

## 2) 인터넷에 배포 (Vercel + Supabase, 둘 다 무료 플랜 가능)

1. **Supabase** (supabase.com) → New project → SQL Editor 에 `supabase/schema.sql` 붙여넣고 Run
   → Project Settings → API 에서 `Project URL`, `service_role` 키 복사
2. **Vercel** (vercel.com) → Add New Project → 이 GitHub 저장소 선택 → **Root Directory: `ai-talk-room`**
3. Environment Variables 에 AI 키들 + `APP_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` 입력 → Deploy
4. 배포 주소로 접속 → 비밀번호 입력 → 👥 에서 AI 멤버 확인 → 단톡방에서 말 걸기!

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

### 네이버·유튜브 (반자동)
승인하면 `👑 대표 할 일`에 "직접 올려야 하는 글"로 뜹니다 → `본문 복사` → `글쓰기 열기` → 붙여넣기 → `🚀 발행했어요`.
완전 자동화를 원하면 Make/Zapier 시나리오를 만들고 `PUBLISH_WEBHOOK_URL` 에 넣으세요. 발행 시 아래 JSON이 전송되고, 응답에 `{"url": "..."}` 를 주면 발행완료로 기록됩니다.

```json
{ "event": "publish", "platform": "naver", "id": "...", "title": "...", "content": "...",
  "hashtags": ["#..."], "full_text": "...", "slides": [...], "card_images": ["https://.../api/card/<id>/0"] }
```

## 사용 팁
- 💬 "연말 매출 올릴 아이디어 각자 내고 서로 평가해줘" → 6개 AI가 돌아가며 토론
- 💬 "@Gemini 요즘 SNS 트렌드 알려줘" → Gemini만 답
- 📝 "크리스마스 이벤트 네이버랑 인스타 글 써줘" → 팀장 AI가 플랫폼별로 배분 → 작가 AI 작성 → 검수 AI 검토
- 📝 "인스타 글 더 짧게 고쳐줘", "다 승인해" → 수정 지시 / 채팅으로 승인
- 우측 상단 **자동진행** 스위치를 끄면 AI들이 멈춥니다.
- Claude 기본 모델은 `claude-opus-5-5` (`CLAUDE_MODEL`로 변경). 다른 AI는 👥 멤버에서 모델 선택.

## 구조
```
app/api/step      에이전트 1턴 실행(NDJSON 스트리밍) — 브라우저가 idle 까지 반복 호출
app/api/card      카드뉴스 이미지 생성(JPG)
lib/engine.ts     누가 말할 차례인지(멘션·라운드) + 콘텐츠 작업 흐름(작성→검수→디자인→승인→발행)
lib/providers.ts  AI 회사 목록·기본 멤버·역할
lib/llm.ts        회사별 호출(Claude SDK / OpenAI 호환 API), 모델 자동 선택, OpenRouter 우회
lib/agents.ts     대화·역할별 프롬프트, JSON 스키마, 데모 응답
lib/publish.ts    스레드/인스타/웹훅 발행
lib/kakao.ts      카카오 나에게 보내기
lib/bridge.ts     공유 게시판(깃허브 이슈·구글드라이브) 동기화
bridge/           구글드라이브용 Apps Script
lib/store.ts      Supabase / 파일 저장소
```
