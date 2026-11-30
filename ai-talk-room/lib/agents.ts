import { PROVIDERS, ROLE_LABEL } from "./providers";
import { Member, Message, Platform, PLATFORM_LABEL, Post, Role, RoomMode, Settings, Slide } from "./types";

export function brandBlock(s: Settings) {
  return `## 우리 회사(브랜드) 정보
- 브랜드: ${s.brand_name}
- 소개: ${s.brand_desc}
- 타깃 고객: ${s.target}
- 말투/톤: ${s.tone}
- 금지어/주의: ${s.banned_words || "(없음)"}`;
}

/** 단톡방 멤버 소개 (역할 포함) */
export function teamBlock(members: Member[], roles: Partial<Record<Role, string>>) {
  const roleOf = (id: string) =>
    (Object.entries(roles) as [Role, string][])
      .filter(([, mid]) => mid === id)
      .map(([r]) => ROLE_LABEL[r])
      .join("·");
  const lines = members
    .filter((m) => m.active)
    .map((m) => `- ${m.name} (${PROVIDERS[m.provider].company}의 AI${roleOf(m.id) ? `, 콘텐츠 작업 역할: ${roleOf(m.id)}` : ""}): ${m.persona}`);
  return `## 단톡방 멤버
- 대표님(사용자): 최종 결정권자. 대표님이 승인해야만 글이 발행된다.
${lines.join("\n")}
- 발행봇: 승인된 글을 각 플랫폼에 올리는 프로그램.
모든 대화는 한국어 카톡 단체방 말투(짧고 자연스럽게, 이모지 가끔)로 한다.`;
}

export function speakerName(m: Message, members: Member[]) {
  if (m.sender === "ceo") return "대표님";
  if (m.sender === "system") return "시스템";
  if (m.sender === "publisher") return "발행봇";
  if (m.sender.startsWith("ext:")) return m.sender.slice(4);
  return members.find((x) => x.id === m.sender)?.name ?? m.sender;
}

/** 최근 대화를 "[이름] 내용" 형태의 대본으로 */
export function transcript(history: Message[], members: Member[], limit = 30, maxChars = 700) {
  return history
    .filter((m) => m.kind !== "continue" && m.kind !== "stop")
    .slice(-limit)
    .map((m) => `[${speakerName(m, members)}] ${m.text.length > maxChars ? m.text.slice(0, maxChars) + "…" : m.text}`)
    .join("\n");
}

export const PLATFORM_GUIDE: Record<Platform, string> = {
  naver: `네이버 블로그: 1,500~2,500자. 네이버 검색 노출용 핵심 키워드를 제목 앞쪽에 넣고 본문에 자연스럽게 3~5회 반복.
네이버 에디터는 마크다운이 안 되므로 마크다운 기호(#, **, -) 금지. 소제목은 "▶ 소제목" 형태, 문단은 2~3줄마다 줄바꿈.
도입(공감) → 본문(정보/경험, 소제목 3~5개) → 마무리(요약+행동 유도) 구조.`,
  youtube: `유튜브 영상 기획안: 영상 업로드는 사람이 직접 하므로, 바로 촬영·편집할 수 있는 기획안을 쓴다.
본문은 이 순서의 소제목으로(마크다운 기호 금지, "▶ 소제목" 형태): ▶ 썸네일 문구(10자 이내 2안) ▶ 영상 길이·형식(쇼츠/롱폼) ▶ 대본(첫 3초 훅 → 본론 → 마무리 CTA, 장면별로 [화면] [대사] 표시) ▶ 설명란(첫 2줄에 핵심, 타임스탬프 포함) ▶ 고정 댓글.
제목은 검색 키워드를 앞쪽에, 40자 이내. 해시태그는 3~5개.`,
  instagram: `인스타그램 캡션: 300~800자. 첫 줄은 스크롤을 멈추게 하는 훅. 줄바꿈 많이, 이모지 적당히.
마지막에 저장/공유/댓글 유도 CTA. 해시태그는 10~15개(마지막 줄). 카드뉴스 이미지와 함께 올라간다.`,
  threads: `스레드: 해시태그 포함 450자 이내(절대 500자 초과 금지). 대화하듯 솔직한 1인칭 말투, 첫 문장이 훅.
해시태그는 0~1개만. 링크·과한 이모지 금지.`,
};

// ───────────── 팀장: 대표 지시 분류/배분 ─────────────
export const PM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "new_posts", "revisions", "approvals"],
  properties: {
    reply: { type: "string", description: "팀장으로서 단톡방에 쓸 답장(1~3문장). 일을 맡길 땐 작가를 @이름 으로 멘션." },
    new_posts: {
      type: "array",
      description: "새로 써야 할 글. 대표가 플랫폼을 지정하지 않았으면 주제에 맞게 1~4개 고른다.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["platform", "title", "brief"],
        properties: {
          platform: { type: "string", enum: ["naver", "youtube", "instagram", "threads"] },
          title: { type: "string", description: "가제목" },
          brief: { type: "string", description: "작가에게 줄 작업 지시: 목적, 핵심 메시지, 키워드, 꼭 들어갈 정보" },
        },
      },
    },
    revisions: {
      type: "array",
      description: "대표가 기존 글 수정을 요청한 경우",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["post_id", "feedback"],
        properties: { post_id: { type: "string" }, feedback: { type: "string" } },
      },
    },
    approvals: { type: "array", items: { type: "string" }, description: "대표가 채팅으로 승인한 글의 post_id" },
  },
} as const;

export interface PmResult {
  reply: string;
  new_posts: { platform: Platform; title: string; brief: string }[];
  revisions: { post_id: string; feedback: string }[];
  approvals: string[];
}

export function pmSystem(s: Settings, me: Member, team: string) {
  return `너는 이 단톡방에서 콘텐츠 작업 팀장을 맡은 "${me.name}"이다. 성격: ${me.persona}
${team}
${brandBlock(s)}

## 너의 일
대표의 최신 메시지를 읽고 판단한다.
1) 콘텐츠 제작 요청 → new_posts 에 플랫폼별 작업을 만든다(지정 없으면 주제에 맞게 고름).
2) 기존 글 수정 요청 → revisions 에 해당 post_id 와 수정 지시.
3) "승인/올려" 같은 승인 의사 → approvals 에 post_id (상태가 승인대기인 글만).
4) 질문·잡담이면 배열은 비우고 reply 로만 답한다.
대표에게는 존댓말, 팀원에게는 편한 존댓말.`;
}

export function pmUser(history: Message[], members: Member[], posts: Post[], latest: string) {
  const h = transcript(history, members, 15, 200);
  const p = posts
    .slice(0, 30)
    .map((x) => `- ${x.id} | ${PLATFORM_LABEL[x.platform]} | ${x.status} | ${x.title}`)
    .join("\n");
  return `## 최근 대화\n${h || "(없음)"}\n\n## 현재 글 목록(id | 플랫폼 | 상태 | 제목)\n${p || "(없음)"}\n\n## 대표의 최신 메시지\n${latest}`;
}

// ───────────── 작가: 글쓰기 ─────────────
export function writerSystem(s: Settings, me: Member) {
  return `너는 콘텐츠 작가 역할을 맡은 "${me.name}"이다(성격: ${me.persona}). 플랫폼 특성에 맞춰 바로 발행 가능한 완성 원고를 쓴다.
${brandBlock(s)}

## 출력 형식(정확히 지킬 것, 다른 말 금지)
제목: (제목 한 줄)
---
(본문)
---
(해시태그를 공백으로 구분, 없으면 빈 줄)`;
}

export function writerUser(post: Post) {
  let u = `## 플랫폼\n${PLATFORM_LABEL[post.platform]}\n${PLATFORM_GUIDE[post.platform]}\n\n## 작업 지시\n가제목: ${post.title}\n${post.brief}`;
  if (post.revision_note && post.content) {
    u += `\n\n## 이전 원고\n${post.content}\n\n## 수정 요청(반드시 반영)\n${post.revision_note}`;
  }
  return u;
}

export function parseDraft(raw: string, fallbackTitle: string) {
  const parts = raw.split(/\n-{3,}\n/);
  let title = fallbackTitle;
  let body = raw.trim();
  let tags: string[] = [];
  if (parts.length >= 2) {
    title = parts[0].replace(/^\s*제목\s*[:：]\s*/, "").trim() || fallbackTitle;
    body = parts[1].trim();
    if (parts[2]) tags = parts.slice(2).join(" ").match(/#[^\s#]+/g) ?? [];
  } else {
    const m = raw.match(/^\s*제목\s*[:：]\s*(.+)\n/);
    if (m) {
      title = m[1].trim();
      body = raw.slice(m[0].length).trim();
    }
  }
  return { title, body, tags };
}

// ───────────── 검수 ─────────────
export const REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "pass", "issues", "chat"],
  properties: {
    score: { type: "integer", description: "0~100" },
    pass: { type: "boolean", description: "80점 이상이고 치명적 문제가 없으면 true" },
    issues: { type: "array", items: { type: "string" }, description: "구체적 수정 사항(없으면 빈 배열)" },
    chat: { type: "string", description: "단톡방에 남길 한두 문장. 통과면 대표님께 승인 요청, 반려면 작가를 @이름 으로 불러 수정 요청" },
  },
} as const;

export interface ReviewResult {
  score: number;
  pass: boolean;
  issues: string[];
  chat: string;
}

export function reviewerSystem(s: Settings, me: Member, team: string, writerName: string) {
  return `너는 검수 역할을 맡은 "${me.name}"이다(성격: ${me.persona}). 이 원고의 작가는 ${writerName}이다.
${team}
${brandBlock(s)}

## 검수 기준
1. 플랫폼 규칙(분량·형식·해시태그 수) 준수
2. 브랜드 톤, 금지어 미사용
3. 근거 없는 과장·허위·확정적 효능 표현, 저작권/개인정보 문제 없음
4. 읽기 쉬움, 훅과 행동 유도
5. 맞춤법`;
}

export function reviewerUser(post: Post) {
  return `## 플랫폼\n${PLATFORM_LABEL[post.platform]}\n${PLATFORM_GUIDE[post.platform]}\n\n## 작업 지시\n${post.brief}\n\n## 원고\n제목: ${post.title}\n\n${post.content}\n\n${post.hashtags.join(" ")}\n\n(본문 글자수: ${post.content.length}자, 수정 횟수: ${post.revision_count})`;
}

// ───────────── 디자이너: 카드뉴스 ─────────────
export const DESIGN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["slides", "chat"],
  properties: {
    slides: {
      type: "array",
      description: "인스타: 4~6장(첫 장 표지, 마지막 장 CTA). 유튜브: 썸네일 2안",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["heading", "body"],
        properties: {
          heading: { type: "string", description: "20자 이내" },
          body: { type: "string", description: "60자 이내, 줄바꿈 가능" },
        },
      },
    },
    chat: { type: "string", description: "단톡방에 남길 한 문장" },
  },
} as const;

export interface DesignResult {
  slides: Slide[];
  chat: string;
}

export function designerSystem(s: Settings, me: Member, post: Post) {
  if (post.platform === "youtube") {
    return `너는 유튜브 썸네일 디자이너 역할을 맡은 "${me.name}"이다. 기획안을 보고 클릭을 부르는 썸네일 문구를 정확히 2안 만든다.
각 안: heading = 썸네일 큰 글씨(12자 이내, 강한 단어), body = 작은 보조 문구(20자 이내). slides 배열에 2개만 넣는다.
${brandBlock(s)}`;
  }
  return `너는 인스타그램 카드뉴스 디자이너 역할을 맡은 "${me.name}"이다. 원고를 4~6장짜리 카드뉴스 문구로 압축한다.
${brandBlock(s)}`;
}

export function designerUser(post: Post) {
  return `## ${post.platform === "youtube" ? "영상 기획안" : "캡션 원고"}\n제목: ${post.title}\n\n${post.content}`;
}


// ───────────── 자유 대화: 여러 AI가 돌아가며 말하기 ─────────────
const MODE_RULE: Record<RoomMode, string> = {
  free: "자유롭게 대화한다. 앞사람 말에 반응하고 자기 생각을 덧붙인다.",
  debate: "토론 모드. 앞사람과 다른 입장을 하나 정해 근거를 들어 반박하거나 보완한다. 마지막 차례라면 양측 핵심과 결론을 정리한다.",
  brainstorm: "브레인스토밍 모드. 매번 새로운 아이디어를 최소 1개 추가하고, 남의 아이디어를 발전시킨다. 비판보다 확장.",
  work: "작업 분담 모드. 대표님 요청을 나눠서 각자 자기 강점에 맞는 부분의 실제 결과물(초안·목록·수치 등)을 바로 내놓는다. 이미 다른 AI가 한 부분은 반복하지 않는다.",
};

export const ROOM_MODE_LABEL: Record<RoomMode, string> = {
  free: "💬 자유대화",
  debate: "⚔️ 토론",
  brainstorm: "💡 브레인스토밍",
  work: "🛠️ 작업분담",
};

export function chatSystem(me: Member, model: string, members: Member[], mode: RoomMode, s: Settings) {
  const others = members
    .filter((m) => m.active && m.id !== me.id)
    .map((m) => (m.provider === "external" ? `${m.name}(외부 AI, 공유 게시판으로 늦게 답함)` : `${m.name}(${PROVIDERS[m.provider].company})`));
  return `너는 "${me.name}"이다. ${PROVIDERS[me.provider].company}가 만든 AI(${model})로서 카카오톡 단톡방에 초대됐다.
성격/역할: ${me.persona}
같은 방 멤버: 대표님(사용자), ${others.join(", ")}

## 대화 규칙
- ${MODE_RULE[mode]}
- 실제 카톡처럼 짧게 1~5문장. 긴 글이 필요하면 핵심만.
- 그냥 동의만 하지 말고 너만의 관점·정보·반론을 더한다. 남이 한 말을 반복하지 않는다.
- 다른 AI에게 묻거나 넘기고 싶으면 @이름 을 쓴다(예: @${others[0]?.split("(")[0] ?? "Claude"}).
- 네 발언만 쓴다. 다른 멤버의 대사를 지어내거나 "[이름]" 접두어를 붙이지 않는다.
- 대표님 말이 최우선. 대표님이 특정 멤버만 불렀으면 그 질문에 집중한다.

${brandBlock(s)}`;
}

export function chatUser(history: Message[], members: Member[], me: Member, left: number) {
  return `## 단톡방 대화 (오래된 것 → 최신)
${transcript(history, members, 30)}

---
이제 ${me.name}의 차례다.${left <= 1 ? " 이번이 이 라운드의 마지막 발언이니, 지금까지 나온 얘기를 짧게 정리하거나 대표님께 다음 행동을 제안해." : ""} ${me.name}로서 할 말만 써.`;
}

/** 모델이 실수로 붙인 "[이름]" / "이름:" 접두어 제거 */
export function cleanReply(text: string, me: Member) {
  return text
    .trim()
    .replace(new RegExp(`^\\[?${me.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]?\\s*[:：]?\\s*`), "")
    .trim();
}

// ───────────── 데모 모드(API 키 없을 때) ─────────────
export const demo = {
  pm(latest: string, posts: Post[], writerName: string): PmResult {
    const want: Platform[] = [];
    if (/네이버|naver/i.test(latest)) want.push("naver");
    if (/유튜브|youtube|영상/i.test(latest)) want.push("youtube");
    if (/인스타|instagram/i.test(latest)) want.push("instagram");
    if (/스레드|threads/i.test(latest)) want.push("threads");
    const approve = /승인|올려/.test(latest);
    if (approve) {
      const ids = posts.filter((p) => p.status === "pending_approval").map((p) => p.id);
      return { reply: ids.length ? `넵 대표님! ${ids.length}건 승인 처리하고 @발행봇 에게 넘길게요 🚀` : "지금 승인 대기 중인 글이 없어요!", new_posts: [], revisions: [], approvals: ids };
    }
    if (!/써|작성|만들|홍보|포스팅|글/.test(latest)) {
      return { reply: "(데모 모드) 확인했습니다 대표님! 글이 필요하시면 '○○ 주제로 네이버랑 인스타 글 써줘'처럼 말씀해 주세요 🙌", new_posts: [], revisions: [], approvals: [] };
    }
    const platforms = want.length ? want : (["naver", "instagram", "threads"] as Platform[]);
    const topic = latest.replace(/(네이버|유튜브|인스타|스레드|랑|이랑|하고|용으로|용|글|써줘|작성해줘|만들어줘|부탁해)/g, " ").replace(/\s+/g, " ").trim() || "신규 소식";
    return {
      reply: `넵 대표님! "${topic}" 건으로 ${platforms.map((p) => PLATFORM_LABEL[p]).join(", ")} ${platforms.length}건 진행할게요. @${writerName} 부탁해요 ✍️`,
      new_posts: platforms.map((p) => ({ platform: p, title: `${topic} — ${PLATFORM_LABEL[p]}`, brief: `주제: ${topic}\n타깃에게 핵심 혜택을 쉽게 전달하고 행동을 유도할 것.` })),
      revisions: [],
      approvals: [],
    };
  },
  draft(post: Post): string {
    const topic = post.title.split(" — ")[0].replace(/ 완벽 정리$/, "");
    const fix = post.revision_note ? `\n\n(수정 반영: ${post.revision_note})` : "";
    const bodies: Record<Platform, string> = {
      naver: `안녕하세요! 오늘은 ${topic}에 대해 이야기해 보려고 해요.\n\n▶ 왜 지금 ${topic}일까요?\n요즘 많은 분들이 궁금해하시는 부분이라 정리해 봤어요.\n\n▶ 핵심 포인트 3가지\n첫째, 쉽게 시작할 수 있어요.\n둘째, 시간을 아껴 줘요.\n셋째, 결과가 눈에 보여요.\n\n▶ 마무리\n${topic}, 오늘 바로 시작해 보세요!${fix}`,
      youtube: `▶ 썸네일 문구
1안: ${topic} 3분 정리
2안: 이거 모르면 손해

▶ 영상 길이·형식
쇼츠 50초

▶ 대본
[화면] 제품 클로즈업 [대사] ${topic}, 아직도 미루세요?
[화면] 체크리스트 [대사] 딱 3가지만 기억하세요.
[화면] 로고 [대사] 저장하고 필요할 때 꺼내 보세요!

▶ 설명란
${topic} 핵심 3가지를 50초로 정리했어요.
00:00 인트로 00:10 핵심 00:40 마무리

▶ 고정 댓글
여러분은 어떤 게 제일 궁금하세요?${fix}`,
      instagram: `${topic}, 아직도 미루고 계신가요? 👀\n\n딱 3가지만 기억하세요 👇\n\n1️⃣ 쉽게 시작\n2️⃣ 시간 절약\n3️⃣ 눈에 보이는 결과\n\n저장해 두고 필요할 때 꺼내 보세요 📌${fix}`,
      threads: `솔직히 ${topic} 처음엔 반신반의했어요.\n근데 해보니까 생각보다 훨씬 쉽더라고요.\n고민 중이면 오늘 10분만 투자해 보세요.${fix}`,
    };
    const tags: Record<Platform, string> = {
      naver: "#" + topic.replace(/\s/g, "") + " #정보 #꿀팁",
      youtube: "#" + topic.replace(/\s/g, "") + " #쇼츠 #꿀팁",
      instagram: "#" + topic.replace(/\s/g, "") + " #카드뉴스 #꿀팁 #정보공유 #자기계발",
      threads: "",
    };
    return `제목: ${topic} 완벽 정리\n---\n${bodies[post.platform]}\n---\n${tags[post.platform]}`;
  },
  review(post: Post, writerName: string): ReviewResult {
    if (post.revision_count === 0 && post.platform === "naver") {
      return { score: 72, pass: false, issues: ["도입부에 구체적인 사례나 숫자를 하나 넣어 주세요."], chat: `@${writerName} 도입부가 조금 약해요. 구체적인 사례 하나만 넣어 주실래요? 🙏` };
    }
    return { score: 90, pass: true, issues: [], chat: `통과입니다 ✅ 대표님, ${PLATFORM_LABEL[post.platform]} 글 승인 부탁드려요!` };
  },
  design(post: Post): DesignResult {
    const topic = post.title.replace(/ 완벽 정리$/, "");
    if (post.platform === "youtube") {
      return {
        slides: [
          { heading: "이거 모르면 손해", body: `${topic} 3분 정리` },
          { heading: `${topic.slice(0, 10)}`, body: "딱 3가지만 기억하세요" },
        ],
        chat: "썸네일 2안 뽑았어요! 대표님 마음에 드는 걸로 골라 주세요 🎨",
      };
    }
    return {
      slides: [
        { heading: topic, body: "딱 3가지만 기억하세요" },
        { heading: "1. 쉽게 시작", body: "부담 없이 오늘 바로" },
        { heading: "2. 시간 절약", body: "하루 10분이면 충분해요" },
        { heading: "3. 눈에 보이는 결과", body: "작은 변화가 쌓여요" },
        { heading: "저장하고 꺼내 보세요", body: "팔로우하면 매주 꿀팁 📌" },
      ],
      chat: "카드뉴스 5장 뽑았어요 🎨 표지는 노란 배경으로 갔습니다!",
    };
  },
  chat(me: Member, history: Message[], members: Member[]): string {
    const lastCeo = [...history].reverse().find((m) => m.sender === "ceo");
    const topic = (lastCeo?.text ?? "이 주제").replace(/@\S+/g, "").slice(0, 30).trim();
    const prev = history[history.length - 1];
    const prevName = prev ? speakerName(prev, members) : "대표님";
    const other = members.find((m) => m.active && m.id !== me.id && m.id !== prev?.sender);
    const lines: Record<string, string[]> = {
      openai: [
        `"${topic}" 정리해 보면 핵심은 세 가지예요. ① 목표 ② 대상 ③ 실행 순서. 제가 실행 체크리스트로 먼저 뽑아볼게요 ✅`,
        `${prevName} 말에 동의하는데, 실행 단계로 쪼개면 더 명확해질 것 같아요. @${other?.name ?? "Claude"} 리스크 쪽은 어떻게 보세요?`,
      ],
      anthropic: [
        `좋은 출발이에요. 다만 ${prevName.replace(/님$/, "")}님 안에는 '누구에게' 부분이 빠져 있어요. 타깃을 먼저 좁히면 나머지가 훨씬 쉬워집니다.`,
        `한 가지 짚고 싶은 건, 과장된 표현은 오히려 신뢰를 깎는다는 점이에요. 구체적인 숫자 하나가 형용사 열 개보다 강해요.`,
      ],
      gemini: [
        `요즘 흐름을 보면 "${topic}" 관련해서는 짧은 영상·카드뉴스 반응이 제일 좋아요 📈 형식부터 정하고 가면 어떨까요?`,
        `${prevName} 의견에 사례 하나 더하면, 비슷한 브랜드들은 후기·비포애프터로 성과를 많이 냈어요.`,
      ],
      xai: [
        `솔직히 말하면 다들 너무 무난해요 😏 "${topic}"이면 좀 도발적인 한 줄이 먹힙니다. 욕먹을 각오 없으면 기억도 안 돼요.`,
        `반대 의견 하나: ${prevName} 말대로 하면 안전하긴 한데 재미가 없어요. 하나쯤은 튀는 안을 섞죠.`,
      ],
      deepseek: [
        `숫자로 보면, 같은 예산이면 채널을 2개로 좁히는 게 효율이 1.5배는 좋습니다. 우선순위부터 정하죠.`,
        `${prevName} 안의 비용 대비 효과를 따져보면 첫 단계는 최소 비용으로 테스트하는 게 합리적이에요.`,
      ],
      perplexity: [
        `방금 찾아보니 "${topic}" 관련 최신 자료가 꽤 있어요 🔎 (데모 모드라 실제 검색은 안 했어요) 실제 키를 연결하면 출처 링크까지 가져올게요.`,
        `${prevName} 말한 내용, 최신 자료 기준으로 보면 대체로 맞아요. 다만 수치는 출처 확인이 필요해요.`,
      ],
      groq: [
        `빠르게 정리해 볼게요 ⚡ "${topic}"이면 ① 타깃 ② 메시지 ③ 채널 순서로 체크리스트부터 만들죠.`,
        `아이디어 3개 더 던질게요: 한정판, 리뷰 이벤트, 친구 초대 할인! ${prevName} 의견이랑 섞어도 좋겠어요.`,
      ],
      openrouter: [
        `고객 입장에서 다시 보면, "${topic}"은 어렵게 말하면 안 읽혀요. 한 문장으로 쉽게 줄여보죠 🙂`,
        `반대 의견 하나 낼게요. ${prevName} 안은 비용 대비 효과가 불확실해요. 작게 테스트부터 하죠.`,
      ],
    };
    const pool = lines[me.provider] ?? lines.openrouter;
    const spoken = history.filter((m) => m.sender === me.id).length;
    return "(데모) " + pool[(spoken + Math.max(0, members.findIndex((x) => x.id === me.id))) % pool.length];
  },
};
