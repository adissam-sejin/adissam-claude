import { Message, Platform, PLATFORM_LABEL, Post, Sender, Settings, Slide } from "./types";

export interface AgentProfile {
  name: string;
  role: string;
  emoji: string;
  color: string;
}

export const AGENTS: Record<Exclude<Sender, "ceo" | "system">, AgentProfile> = {
  pm: { name: "오팀장", role: "PM · 업무 배분", emoji: "🧑‍💼", color: "#4F7CFF" },
  writer: { name: "김작가", role: "콘텐츠 작가", emoji: "✍️", color: "#FF8A3D" },
  reviewer: { name: "이검수", role: "검수 담당", emoji: "🔍", color: "#12B886" },
  designer: { name: "박디자", role: "카드뉴스 디자이너", emoji: "🎨", color: "#BE4BDB" },
  publisher: { name: "발행봇", role: "자동 발행", emoji: "🚀", color: "#495057" },
};

export function brandBlock(s: Settings) {
  return `## 우리 회사(브랜드) 정보
- 브랜드: ${s.brand_name}
- 소개: ${s.brand_desc}
- 타깃 고객: ${s.target}
- 말투/톤: ${s.tone}
- 금지어/주의: ${s.banned_words || "(없음)"}`;
}

const TEAM = `## 팀(카톡방 멤버)
- 대표(사용자): 최종 승인권자. 대표가 승인해야만 발행된다.
- 오팀장(PM): 대표의 지시를 받아 업무를 쪼개 담당자에게 배분한다.
- 김작가: 플랫폼별 글을 쓴다.
- 이검수: 사실·톤·플랫폼 규칙·금지어를 검수한다.
- 박디자: 인스타 카드뉴스 슬라이드 문구를 만든다.
- 발행봇: 대표 승인이 끝난 글을 각 플랫폼에 발행한다.
모든 대화는 한국어 카톡 단체방 말투(짧고 자연스럽게, 이모지 가끔)로 한다.`;

export const PLATFORM_GUIDE: Record<Platform, string> = {
  naver: `네이버 블로그: 1,500~2,500자. 네이버 검색 노출용 핵심 키워드를 제목 앞쪽에 넣고 본문에 자연스럽게 3~5회 반복.
네이버 에디터는 마크다운이 안 되므로 마크다운 기호(#, **, -) 금지. 소제목은 "▶ 소제목" 형태, 문단은 2~3줄마다 줄바꿈.
도입(공감) → 본문(정보/경험, 소제목 3~5개) → 마무리(요약+행동 유도) 구조.`,
  tistory: `티스토리 블로그: 1,500~3,000자. 구글 검색(SEO) 기준. 마크다운 사용 가능(## 소제목, 목록).
명확한 제목, 첫 문단에 핵심 요약, 소제목 3~5개, 마지막에 요약 정리.`,
  instagram: `인스타그램 캡션: 300~800자. 첫 줄은 스크롤을 멈추게 하는 훅. 줄바꿈 많이, 이모지 적당히.
마지막에 저장/공유/댓글 유도 CTA. 해시태그는 10~15개(마지막 줄). 카드뉴스 이미지와 함께 올라간다.`,
  threads: `스레드: 해시태그 포함 450자 이내(절대 500자 초과 금지). 대화하듯 솔직한 1인칭 말투, 첫 문장이 훅.
해시태그는 0~1개만. 링크·과한 이모지 금지.`,
};

// ───────────── 오팀장: 대표 메시지 분류/배분 ─────────────
export const PM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "new_posts", "revisions", "approvals"],
  properties: {
    reply: { type: "string", description: "오팀장이 단톡방에 쓸 답장(1~3문장). 일을 맡길 땐 @김작가 처럼 멘션." },
    new_posts: {
      type: "array",
      description: "새로 써야 할 글. 대표가 플랫폼을 지정하지 않았으면 주제에 맞게 1~4개 고른다.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["platform", "title", "brief"],
        properties: {
          platform: { type: "string", enum: ["naver", "tistory", "instagram", "threads"] },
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

export function pmSystem(s: Settings) {
  return `너는 콘텐츠 마케팅팀의 PM "오팀장"이다.
${TEAM}
${brandBlock(s)}

## 너의 일
대표의 최신 메시지를 읽고 판단한다.
1) 콘텐츠 제작 요청 → new_posts 에 플랫폼별 작업을 만든다(지정 없으면 주제에 맞게 고름).
2) 기존 글 수정 요청 → revisions 에 해당 post_id 와 수정 지시.
3) "승인/올려" 같은 승인 의사 → approvals 에 post_id (상태가 승인대기인 글만).
4) 질문·잡담이면 배열은 비우고 reply 로만 답한다.
대표에게는 존댓말, 팀원에게는 편한 존댓말.`;
}

export function pmUser(history: Message[], posts: Post[], latest: string) {
  const h = history
    .slice(-15)
    .map((m) => `${m.sender === "ceo" ? "대표" : (AGENTS as Record<string, AgentProfile>)[m.sender]?.name ?? "시스템"}: ${m.text.slice(0, 200)}`)
    .join("\n");
  const p = posts
    .slice(0, 30)
    .map((x) => `- ${x.id} | ${PLATFORM_LABEL[x.platform]} | ${x.status} | ${x.title}`)
    .join("\n");
  return `## 최근 대화\n${h || "(없음)"}\n\n## 현재 글 목록(id | 플랫폼 | 상태 | 제목)\n${p || "(없음)"}\n\n## 대표의 최신 메시지\n${latest}`;
}

// ───────────── 김작가: 글쓰기 ─────────────
export function writerSystem(s: Settings) {
  return `너는 콘텐츠 작가 "김작가"다. 플랫폼 특성에 맞춰 바로 발행 가능한 완성 원고를 쓴다.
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

// ───────────── 이검수: 검수 ─────────────
export const REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "pass", "issues", "chat"],
  properties: {
    score: { type: "integer", description: "0~100" },
    pass: { type: "boolean", description: "80점 이상이고 치명적 문제가 없으면 true" },
    issues: { type: "array", items: { type: "string" }, description: "구체적 수정 사항(없으면 빈 배열)" },
    chat: { type: "string", description: "단톡방에 남길 한두 문장. 통과면 대표에게 승인 요청, 반려면 @김작가 에게 수정 요청" },
  },
} as const;

export interface ReviewResult {
  score: number;
  pass: boolean;
  issues: string[];
  chat: string;
}

export function reviewerSystem(s: Settings) {
  return `너는 꼼꼼한 검수 담당 "이검수"다.
${TEAM}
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

// ───────────── 박디자: 카드뉴스 ─────────────
export const DESIGN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["slides", "chat"],
  properties: {
    slides: {
      type: "array",
      description: "4~6장. 첫 장은 표지(헤드라인 15자 이내), 마지막 장은 CTA",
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

export function designerSystem(s: Settings) {
  return `너는 인스타그램 카드뉴스 디자이너 "박디자"다. 원고를 4~6장짜리 카드뉴스 문구로 압축한다.
${brandBlock(s)}`;
}

export function designerUser(post: Post) {
  return `## 캡션 원고\n제목: ${post.title}\n\n${post.content}`;
}

// ───────────── 데모 모드(API 키 없을 때) ─────────────
export const demo = {
  pm(latest: string, posts: Post[]): PmResult {
    const want: Platform[] = [];
    if (/네이버|naver/i.test(latest)) want.push("naver");
    if (/티스토리|tistory/i.test(latest)) want.push("tistory");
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
    const topic = latest.replace(/(네이버|티스토리|인스타|스레드|랑|이랑|하고|용으로|용|글|써줘|작성해줘|만들어줘|부탁해)/g, " ").replace(/\s+/g, " ").trim() || "신규 소식";
    return {
      reply: `넵 대표님! "${topic}" 건으로 ${platforms.map((p) => PLATFORM_LABEL[p]).join(", ")} ${platforms.length}건 진행할게요. @김작가 부탁해요 ✍️`,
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
      tistory: `## ${topic} 한눈에 정리\n\n바쁜 분들을 위해 핵심만 정리했습니다.\n\n## 1. 무엇인가요?\n- 설명 1\n- 설명 2\n\n## 2. 어떻게 하나요?\n단계별로 따라 하면 됩니다.\n\n## 정리\n${topic}의 핵심은 꾸준함입니다.${fix}`,
      instagram: `${topic}, 아직도 미루고 계신가요? 👀\n\n딱 3가지만 기억하세요 👇\n\n1️⃣ 쉽게 시작\n2️⃣ 시간 절약\n3️⃣ 눈에 보이는 결과\n\n저장해 두고 필요할 때 꺼내 보세요 📌${fix}`,
      threads: `솔직히 ${topic} 처음엔 반신반의했어요.\n근데 해보니까 생각보다 훨씬 쉽더라고요.\n고민 중이면 오늘 10분만 투자해 보세요.${fix}`,
    };
    const tags: Record<Platform, string> = {
      naver: "#" + topic.replace(/\s/g, "") + " #정보 #꿀팁",
      tistory: "#" + topic.replace(/\s/g, "") + " #정리",
      instagram: "#" + topic.replace(/\s/g, "") + " #카드뉴스 #꿀팁 #정보공유 #자기계발",
      threads: "",
    };
    return `제목: ${topic} 완벽 정리\n---\n${bodies[post.platform]}\n---\n${tags[post.platform]}`;
  },
  review(post: Post): ReviewResult {
    if (post.revision_count === 0 && post.platform === "naver") {
      return { score: 72, pass: false, issues: ["도입부에 구체적인 사례나 숫자를 하나 넣어 주세요."], chat: "@김작가 도입부가 조금 약해요. 구체적인 사례 하나만 넣어 주실래요? 🙏" };
    }
    return { score: 90, pass: true, issues: [], chat: `통과입니다 ✅ 대표님, ${PLATFORM_LABEL[post.platform]} 글 승인 부탁드려요!` };
  },
  design(post: Post): DesignResult {
    const topic = post.title.replace(/ 완벽 정리$/, "");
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
};
