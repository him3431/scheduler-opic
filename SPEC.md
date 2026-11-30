# OPIc AL Trainer Web App — MVP Architecture & Specification

> **Purpose:** IM1 학습자가 매일 30분 실전 발화 훈련으로 **OPIc AL**을 달성하고, 검증된 루틴을 URL 하나로 타인에게 공유하기 위한 Local-First 웹 애플리케이션 설계 명세서입니다.  
> **Target Tool:** Antigravity CLI (Agent-Driven Iterative Implementation)

---

## 1. Core Engineering Principles

1. **Local-First & Zero Backend:** 로그인·서버 DB 없이 브라우저 `IndexedDB`(`Dexie.js`)에 모든 학습 기록, 오디오 블롭(또는 메타데이터), SM-2 복습 스케줄을 영구 저장한다. 기기 간 이동 및 공유는 `JSON Export / Import`로 처리한다.
2. **BYOK (Bring Your Own Key):** 기본 훈련(질문 출제, 3단 뼈대, 구동사 미션, 타이머, 녹음, 실시간 STT, SM-2 복습)은 100% 클라이언트 무료 동작을 보장한다. AI 정밀 채점 기능만 사용자가 설정 화면에서 본인 Gemini API Key를 입력(`localStorage` 저장)해 호출한다.
3. **Active Recall First:** 연습 화면에 완성된 영어 스크립트를 노출하지 않는다. 질문 1줄, 3단 뼈대 슬롯, 미션 구동사 뱃지만 제공해 강제 인출(Active Recall)을 유도한다.
4. **Deliberate Practice Gate:** AI 채점에서 시제 오류나 치명적 비문(Red-Flag)이 검출되면, 교정된 문장을 소리 내어 3회 반복 녹음하기 전까지 다음 문제로 넘어가지 않는 집중 교정 모드를 제공한다.

---

## 2. Tech Stack & Directory Structure

### Tech Stack
- **Framework:** Vite + React 18 + TypeScript
- **Styling:** Tailwind CSS + Lucide React Icons
- **Local DB:** Dexie.js (IndexedDB wrapper)
- **Audio & Speech:** Web `MediaRecorder` API + Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)
- **AI Evaluation:** `@google/genai` SDK (Client-side BYOK, model: `gemini-2.5-flash` or configurable)
- **Deployment:** Cloudflare Pages / GitHub Pages (Static SPA)

### Recommended Directory Structure
```text
opic-al-trainer/
├── src/
│   ├── data/
│   │   ├── seedTopics.json        # 8개 서베이 주제 + 24개 기출 질문 + 시너지 어휘
│   │   └── seedPhrasalVerbs.json  # 만능 구동사 10개 + 실시간 STT 매칭 패턴
│   ├── db/
│   │   └── dexie.ts               # IndexedDB 스키마 (attempts, srsCards, settings)
│   ├── prompts/
│   │   └── opicEvaluator.ts       # OPIc AL 루브릭 시스템 프롬프트 & 응답 파서
│   ├── utils/
│   │   ├── sm2.ts                 # SM-2 간격 반복 알고리즘 계산기
│   │   ├── sttMatcher.ts          # 실시간 STT 구동사 사용 감지 & 침묵 시간 측정
│   │   └── backup.ts              # 학습 데이터 / 커스텀 덱 JSON 내보내기·가져오기
│   ├── components/
│   │   ├── PracticeStage.tsx      # 3단 뼈대 블라인드 훈련 + 타이머 + 녹음 UI
│   │   ├── RedFlagDrill.tsx       # 시제·표현 약점 3회 반복 교정 게이트
│   │   ├── SRSReviewQueue.tsx     # 스피킹 청크 SM-2 복습 화면
│   │   ├── LevelProgressBar.tsx   # 5단계(IM1 -> AL) Exit Gate 달성도 대시보드
│   │   └── SettingsModal.tsx      # BYOK API Key 설정 및 JSON Export/Import
│   └── types/
│       └── opic.ts                # 핵심 TypeScript 데이터 모델
└── SPEC.md                        # 본 문서
```

---

## 3. Data Schema (`src/types/opic.ts`)

```typescript
export type TopicGroup = 'OUTDOOR_ACTIVE' | 'CULTURE_MEDIA' | 'RELAX_SPACE';

export type QuestionType =
  | 'DESCRIPTION'       // 묘사 (현재 시제 중심)
  | 'ROUTINE'           // 습관/루틴 (현재 시제 + 빈도 부사)
  | 'PAST_EXPERIENCE'   // 과거 경험 (과거 시제 일관성 핵심)
  | 'ROLEPLAY_ASK'      // 11번: 질문하기
  | 'ROLEPLAY_PROBLEM'  // 12번: 문제 해결 & 대안 2개
  | 'COMPARISON_ISSUE'; // 14~15번: 과거 vs 현재 비교 / 사회 이슈

export type TargetLevelStage = 1 | 2 | 3 | 4 | 5;

export interface Topic {
  id: string;
  nameKo: string;
  nameEn: string;
  group: TopicGroup;
  keyVocab: { word: string; meaningKo: string }[];
}

export interface Question {
  id: string;
  topicId: string;
  type: QuestionType;
  minStage: TargetLevelStage;
  promptEn: string;
  promptKoHint: string;
  targetSeconds: number; // Stage 1: 60s, Stage 2: 75s, Stage 3+: 90s
  requiredTense: 'PRESENT' | 'PAST' | 'MIXED';
  recommendedPhrasalVerbIds: string[];
  skeletonHints: {
    intro: string;
    body: string;
    conclusion: string;
  };
}

export interface PhrasalVerb {
  id: string;
  expression: string;
  meaningKo: string;
  nuanceNote: string;
  exampleEn: string;
  /** 실시간 STT에서 시제 변화(과거형, -ing 등)를 모두 잡기 위한 매칭 패턴 */
  sttMatchPatterns: string[];
}

export interface RedFlagItem {
  category: 'TENSE_DRIFT' | 'GRAMMAR' | 'UNNATURAL_LITERAL' | 'REPETITIVE_WORD';
  originalSentence: string;
  correctedSentence: string;
  explanationKo: string;
  completedRepeats: number; // 3회 도달 시 통과
}

export interface AIFeedback {
  estimatedLevel: 'IM1' | 'IM2' | 'IM3' | 'IH' | 'AL';
  scores: {
    structure: number;        // 1~5 (3단 뼈대 및 문단 논리성)
    tenseConsistency: number; // 1~5 (특히 과거 시제 유지율)
    phrasalVerbUsage: number; // 1~5 (구동사 자연스러움)
    vocabDiversity: number;   // 1~5 (반복 어휘 탈피)
    fluencyEstimate: number;  // 1~5 (침묵 및 필러 활용)
  };
  overallCommentKo: string;
  redFlags: RedFlagItem[];
  alUpgradedVersion: string;
  suggestedSrsChunks: {
    frontKoPrompt: string;    // 한글 상황 힌트
    backEnChunk: string;      // 입으로 꺼내야 할 AL 표현 덩어리
    tags: string[];
  }[];
}

export interface RecordingAttempt {
  id?: number;
  questionId: string;
  createdAt: number;
  durationSec: number;
  maxSilenceSec: number;
  transcript: string;
  detectedPhrasalVerbIds: string[];
  audioBlob?: Blob;
  feedback?: AIFeedback;
}

export interface SRSCard {
  id?: number;
  frontKoPrompt: string;
  backEnChunk: string;
  sourceQuestionId?: string;
  tags: string[];
  // SM-2 Parameters
  intervalDays: number;     // 다음 복습까지의 간격 (일)
  repetition: number;       // 연속 성공 횟수
  easeFactor: number;       // 기본값 2.5 (최소 1.3)
  nextReviewAt: number;     // Timestamp (ms)
}
```

---

## 4. Seed Data JSON

### 4.1 만능 구동사 10개 (`src/data/seedPhrasalVerbs.json`)

```json
[
  {
    "id": "pv_chill_out",
    "expression": "chill out",
    "meaningKo": "편하게 쉬다, 멍 때리다",
    "nuanceNote": "집 휴가, 카페, 공원에서 여유롭게 시간을 보낼 때 사용",
    "exampleEn": "I usually just chill out on the couch with some soothing music.",
    "sttMatchPatterns": ["chill out", "chilled out", "chilling out", "chills out"]
  },
  {
    "id": "pv_work_out",
    "expression": "work out",
    "meaningKo": "운동하다 / (일이) 잘 풀리다",
    "nuanceNote": "조깅·자전거 운동 상황 또는 돌발 상황이 잘 해결되었을 때",
    "exampleEn": "I try to work out at least three times a week to stay fit.",
    "sttMatchPatterns": ["work out", "worked out", "working out", "works out"]
  },
  {
    "id": "pv_catch_up_on",
    "expression": "catch up on",
    "meaningKo": "밀린 ~을 하다",
    "nuanceNote": "집 휴가 중 밀린 잠(sleep)이나 영화(movies)를 몰아볼 때",
    "exampleEn": "During my staycation, I caught up on sleep and binge-watched sci-fi movies.",
    "sttMatchPatterns": ["catch up on", "caught up on", "catching up on"]
  },
  {
    "id": "pv_wind_down",
    "expression": "wind down",
    "meaningKo": "긴장을 풀다, 하루를 마무리하다",
    "nuanceNote": "퇴근 후 산책하거나 음악을 들으며 하루 스트레스를 풀 때",
    "exampleEn": "Walking along the trail helps me wind down after a long day at work.",
    "sttMatchPatterns": ["wind down", "wound down", "winding down"]
  },
  {
    "id": "pv_clear_my_head",
    "expression": "clear my head",
    "meaningKo": "머리를 식히다",
    "nuanceNote": "복잡한 생각을 비우기 위해 조깅·걷기·자전거를 탈 때",
    "exampleEn": "Whenever I feel stressed, I go for a quick jog to clear my head.",
    "sttMatchPatterns": ["clear my head", "cleared my head", "clearing my head"]
  },
  {
    "id": "pv_check_out",
    "expression": "check out",
    "meaningKo": "(어디에) 가보다, 확인하다",
    "nuanceNote": "새로 생긴 카페나 개봉한 영화를 보러 갈 때",
    "exampleEn": "Last weekend, I decided to check out a cozy new cafe in my neighborhood.",
    "sttMatchPatterns": ["check out", "checked out", "checking out"]
  },
  {
    "id": "pv_end_up",
    "expression": "end up ~ing",
    "meaningKo": "결국 ~하게 되다",
    "nuanceNote": "과거 에피소드나 계획과 다르게 흘러간 돌발 상황 마무리용 치트키",
    "exampleEn": "It started raining heavily, so we ended up staying at a cafe for three hours.",
    "sttMatchPatterns": ["end up", "ended up", "ending up", "ends up"]
  },
  {
    "id": "pv_come_across",
    "expression": "come across",
    "meaningKo": "우연히 발견하다/마주치다",
    "nuanceNote": "좋은 노래, 숨은 카페, 공원의 멋진 풍경을 우연히 찾았을 때",
    "exampleEn": "I randomly came across this catchy song on Spotify and got hooked.",
    "sttMatchPatterns": ["come across", "came across", "coming across"]
  },
  {
    "id": "pv_get_into",
    "expression": "get into",
    "meaningKo": "~에 푹 빠지다",
    "nuanceNote": "러닝, 특정 영화 장르, 음악 취향이 시작된 계기를 말할 때",
    "exampleEn": "I really got into jogging about a year ago to build up my stamina.",
    "sttMatchPatterns": ["get into", "got into", "getting into", "gotten into"]
  },
  {
    "id": "pv_turn_out",
    "expression": "turn out (to be)",
    "meaningKo": "~인 것으로 드러나다",
    "nuanceNote": "기대하지 않았던 영화·카페·경험이 의외로 좋았을 때",
    "exampleEn": "I didn't expect much, but the movie turned out to be surprisingly great.",
    "sttMatchPatterns": ["turn out", "turned out", "turning out", "turns out"]
  }
]
```

### 4.2 8개 서베이 주제 & 24문항 시드 (`src/data/seedTopics.json`)

```json
{
  "universalFillers": [
    "Well, to be honest,",
    "Let me see...",
    "Come to think of it,",
    "On top of that,",
    "Speaking of which,",
    "Long story short,"
  ],
  "topics": [
    {
      "id": "movie",
      "nameKo": "영화 보기",
      "nameEn": "Watching Movies",
      "group": "CULTURE_MEDIA",
      "keyVocab": [
        { "word": "plot / storyline", "meaningKo": "줄거리" },
        { "word": "twist", "meaningKo": "반전" },
        { "word": "visual effects", "meaningKo": "시각 효과" },
        { "word": "binge-watch", "meaningKo": "정주행하다" },
        { "word": "worth watching", "meaningKo": "볼 가치가 있는" }
      ]
    },
    {
      "id": "park",
      "nameKo": "공원 가기",
      "nameEn": "Going to Parks",
      "group": "OUTDOOR_ACTIVE",
      "keyVocab": [
        { "word": "walking trail", "meaningKo": "산책로" },
        { "word": "well-maintained", "meaningKo": "관리가 잘 된" },
        { "word": "scenery", "meaningKo": "풍경" },
        { "word": "peaceful", "meaningKo": "평화로운" },
        { "word": "packed / crowded", "meaningKo": "사람이 붐비는" }
      ]
    },
    {
      "id": "cafe",
      "nameKo": "카페 가기",
      "nameEn": "Going to Cafes",
      "group": "RELAX_SPACE",
      "keyVocab": [
        { "word": "atmosphere / vibe", "meaningKo": "분위기" },
        { "word": "cozy", "meaningKo": "아늑한" },
        { "word": "spacious", "meaningKo": "넓은" },
        { "word": "signature drink", "meaningKo": "대표 메뉴" },
        { "word": "people-watch", "meaningKo": "사람 구경하다" }
      ]
    },
    {
      "id": "music",
      "nameKo": "음악 감상",
      "nameEn": "Listening to Music",
      "group": "CULTURE_MEDIA",
      "keyVocab": [
        { "word": "lyrics", "meaningKo": "가사" },
        { "word": "catchy", "meaningKo": "귀에 쏙 들어오는" },
        { "word": "soothing", "meaningKo": "마음이 차분해지는" },
        { "word": "upbeat", "meaningKo": "신나는, 경쾌한" },
        { "word": "put me in a good mood", "meaningKo": "기분을 좋게 만들다" }
      ]
    },
    {
      "id": "bicycle",
      "nameKo": "자전거",
      "nameEn": "Riding a Bicycle",
      "group": "OUTDOOR_ACTIVE",
      "keyVocab": [
        { "word": "bike lane", "meaningKo": "자전거 도로" },
        { "word": "breeze", "meaningKo": "산들바람" },
        { "word": "fresh air", "meaningKo": "신선한 공기" },
        { "word": "at my own pace", "meaningKo": "내 페이스대로" },
        { "word": "relieve stress", "meaningKo": "스트레스를 풀다" }
      ]
    },
    {
      "id": "jogging",
      "nameKo": "조깅",
      "nameEn": "Jogging",
      "group": "OUTDOOR_ACTIVE",
      "keyVocab": [
        { "word": "break a sweat", "meaningKo": "땀을 좀 흘리다" },
        { "word": "build up stamina", "meaningKo": "체력을 기르다" },
        { "word": "stay fit / keep in shape", "meaningKo": "체력을 유지하다" },
        { "word": "running gear", "meaningKo": "러닝 장비" },
        { "word": "refreshing", "meaningKo": "상쾌한" }
      ]
    },
    {
      "id": "walking",
      "nameKo": "걷기",
      "nameEn": "Walking",
      "group": "OUTDOOR_ACTIVE",
      "keyVocab": [
        { "word": "stroll", "meaningKo": "가벼운 산책" },
        { "word": "neighborhood", "meaningKo": "동네" },
        { "word": "take a break", "meaningKo": "잠시 쉬다" },
        { "word": "scenic route", "meaningKo": "경치 좋은 길" },
        { "word": "low-impact", "meaningKo": "관절에 무리가 적은" }
      ]
    },
    {
      "id": "staycation",
      "nameKo": "집에서 보내는 휴가",
      "nameEn": "Vacations at Home",
      "group": "RELAX_SPACE",
      "keyVocab": [
        { "word": "staycation", "meaningKo": "집에서 보내는 휴가" },
        { "word": "recharge my batteries", "meaningKo": "에너지를 재충전하다" },
        { "word": "order in", "meaningKo": "배달시켜 먹다" },
        { "word": "lounge around", "meaningKo": "편하게 빈둥거리다" },
        { "word": "hassle", "meaningKo": "번거로움" }
      ]
    }
  ],
  "questions": [
    {
      "id": "q_movie_1",
      "topicId": "movie",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "What kind of movies do you like to watch, and who is your favorite actor or director?",
      "promptKoHint": "좋아하는 영화 장르와 그 이유를 3단 뼈대로 말하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_get_into", "pv_chill_out"],
      "skeletonHints": {
        "intro": "Well, to be honest, I'm really into [장르] movies.",
        "body": "The main reason is that [줄거리/시각효과/긴장감]. Especially...",
        "conclusion": "So whenever I have free time, watching these movies is totally worth it."
      }
    },
    {
      "id": "q_movie_2",
      "topicId": "movie",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "Tell me about your usual routine when you go to see a movie, from before the movie starts to after it ends.",
      "promptKoHint": "영화 보기 전-중-후 루틴을 시간순으로 설명하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_check_out", "pv_wind_down"],
      "skeletonHints": {
        "intro": "When I go to the theater, I have a pretty simple routine.",
        "body": "First, I book tickets online and grab [간식]. After the movie, I usually...",
        "conclusion": "It's a great way for me to wind down on the weekend."
      }
    },
    {
      "id": "q_movie_3",
      "topicId": "movie",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about a memorable movie you watched recently. What was it about, and why did you like or dislike it?",
      "promptKoHint": "최근 인상 깊었던 영화 경험을 끝까지 과거 시제로 말하기",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_turn_out", "pv_end_up"],
      "skeletonHints": {
        "intro": "Come to think of it, I watched a really memorable movie last month.",
        "body": "I didn't expect much at first, but it turned out to be [평가]. The plot had...",
        "conclusion": "I ended up recommending it to all my friends."
      }
    },
    {
      "id": "q_park_1",
      "topicId": "park",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Describe your favorite park in your neighborhood. What does it look like, and what facilities does it have?",
      "promptKoHint": "자주 가는 공원의 풍경과 시설 묘사하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_chill_out", "pv_clear_my_head"],
      "skeletonHints": {
        "intro": "My favorite park is located about [거리] from my house.",
        "body": "It's super well-maintained and has a long walking trail, benches, and...",
        "conclusion": "It's my go-to spot whenever I want to clear my head."
      }
    },
    {
      "id": "q_park_2",
      "topicId": "park",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "What do you usually do when you visit the park, and who do you usually go with?",
      "promptKoHint": "공원에서 주로 하는 활동과 동행인 설명하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_work_out", "pv_wind_down"],
      "skeletonHints": {
        "intro": "I usually go to the park either alone to work out or with [동행인].",
        "body": "On weekdays, I mostly jog or stroll around. On weekends, we grab coffee and...",
        "conclusion": "Spending time there really helps me relieve stress."
      }
    },
    {
      "id": "q_park_3",
      "topicId": "park",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about a memorable or unexpected experience you had at a park.",
      "promptKoHint": "공원에서 겪은 예상치 못한 과거 에피소드 (과거 시제 유지)",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_come_across", "pv_end_up"],
      "skeletonHints": {
        "intro": "I remember one unforgettable afternoon at the park last [계절].",
        "body": "I was just walking along the trail when suddenly [사건 발생]...",
        "conclusion": "Long story short, we ended up [결말], and it became a funny memory."
      }
    },
    {
      "id": "q_cafe_1",
      "topicId": "cafe",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Describe your favorite cafe. Where is it located, and what makes its atmosphere special?",
      "promptKoHint": "최애 카페의 위치, 인테리어, 분위기 묘사하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_chill_out", "pv_come_across"],
      "skeletonHints": {
        "intro": "There's a really cozy cafe I came across near [장소].",
        "body": "The interior is spacious with warm lighting, and their signature drink is...",
        "conclusion": "That's why I love chilling out there on weekend mornings."
      }
    },
    {
      "id": "q_cafe_2",
      "topicId": "cafe",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "How often do you go to cafes, and what do you typically do while you are there?",
      "promptKoHint": "카페 방문 빈도와 카페에서 보내는 시간 묘사하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_catch_up_on", "pv_wind_down"],
      "skeletonHints": {
        "intro": "I'd say I visit a cafe at least [빈도] times a week.",
        "body": "When I go alone, I usually catch up on reading or just people-watch. With friends...",
        "conclusion": "For me, a good cafe is like a second living room."
      }
    },
    {
      "id": "q_cafe_3",
      "topicId": "cafe",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about the last time you visited a new cafe. How did you find it, and how was your experience?",
      "promptKoHint": "최근 새로 가본 카페 경험 (과거 시제 유지)",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_check_out", "pv_turn_out"],
      "skeletonHints": {
        "intro": "Just last weekend, I decided to check out a new cafe I saw online.",
        "body": "When I arrived, it was packed, so I had to wait. However, the coffee turned out to be...",
        "conclusion": "Overall, it was totally worth the wait, and I'll definitely go back."
      }
    },
    {
      "id": "q_music_1",
      "topicId": "music",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "What kind of music do you enjoy listening to, and who is your favorite artist?",
      "promptKoHint": "좋아하는 음악 스타일과 아티스트 소개하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_get_into", "pv_wind_down"],
      "skeletonHints": {
        "intro": "Well, I listen to different genres depending on my mood, but I'm really into [장르/아티스트].",
        "body": "Their lyrics are meaningful, and the melody is super soothing / catchy.",
        "conclusion": "Listening to their songs always puts me in a good mood."
      }
    },
    {
      "id": "q_music_2",
      "topicId": "music",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "When and where do you usually listen to music, and what device do you use?",
      "promptKoHint": "언제 어디서 어떤 기기로 음악을 듣는지 (출퇴근/조깅 연결)",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_work_out", "pv_clear_my_head"],
      "skeletonHints": {
        "intro": "Music is a huge part of my daily routine, especially during my commute and workouts.",
        "body": "I use my smartphone and wireless earbuds. When I work out, I play upbeat tracks...",
        "conclusion": "Honestly, I can't imagine getting through my day without my playlists."
      }
    },
    {
      "id": "q_music_3",
      "topicId": "music",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about a time when you discovered a great song or went to a memorable live performance.",
      "promptKoHint": "좋은 노래를 우연히 발견했거나 라이브를 본 과거 경험",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_come_across", "pv_end_up"],
      "skeletonHints": {
        "intro": "Come to think of it, a few months ago I randomly came across an amazing song.",
        "body": "I was sitting in a cafe when I heard this catchy melody playing in the background...",
        "conclusion": "I ended up listening to it on repeat for the entire week."
      }
    },
    {
      "id": "q_bicycle_1",
      "topicId": "bicycle",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Tell me about where you usually ride your bicycle and what the scenery looks like along the route.",
      "promptKoHint": "자전거 타는 코스와 주변 풍경 묘사하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_clear_my_head", "pv_work_out"],
      "skeletonHints": {
        "intro": "I usually ride my bike along the dedicated bike lane near [장소].",
        "body": "The path is super flat and well-maintained, and you can feel a nice breeze...",
        "conclusion": "It's the perfect route to work out and clear my head at the same time."
      }
    },
    {
      "id": "q_bicycle_2",
      "topicId": "bicycle",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "How often do you ride a bike, and what do you need to prepare before going for a ride?",
      "promptKoHint": "자전거 타는 빈도와 사전 준비 루틴 설명하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_check_out", "pv_wind_down"],
      "skeletonHints": {
        "intro": "Whenever the weather is nice, I try to ride my bike on weekends.",
        "body": "Before heading out, I always check out the weather forecast, grab a helmet and water...",
        "conclusion": "Riding at my own pace really helps me relieve stress from work."
      }
    },
    {
      "id": "q_bicycle_3",
      "topicId": "bicycle",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about a memorable or challenging experience you had while riding a bicycle.",
      "promptKoHint": "자전거 타다 겪은 기억에 남는/힘들었던 과거 일화",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_end_up", "pv_turn_out"],
      "skeletonHints": {
        "intro": "I had a pretty tough but memorable bike ride last [계절].",
        "body": "I planned to ride for just an hour, but I took a wrong turn / the wind was strong...",
        "conclusion": "I was exhausted, yet it turned out to be a great sense of achievement."
      }
    },
    {
      "id": "q_jogging_1",
      "topicId": "jogging",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Where do you usually go jogging, and what do you like most about jogging there?",
      "promptKoHint": "주로 조깅하는 장소와 그곳의 장점 묘사하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_work_out", "pv_clear_my_head"],
      "skeletonHints": {
        "intro": "I usually go jogging at the park / trail right near my apartment.",
        "body": "What I love most is the fresh air and the smooth running track. Plus, seeing other runners...",
        "conclusion": "It makes breaking a sweat feel super refreshing."
      }
    },
    {
      "id": "q_jogging_2",
      "topicId": "jogging",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "Describe your jogging routine. How long do you run, and what do you do before and after jogging?",
      "promptKoHint": "조깅 전 스트레칭-러닝-후 마무리 루틴 설명하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_get_into", "pv_wind_down"],
      "skeletonHints": {
        "intro": "I got into jogging seriously to build up my stamina and stay fit.",
        "body": "First, I do a quick warm-up and turn on upbeat music. Then I run for about [시간/거리]...",
        "conclusion": "After a hot shower, I feel completely recharged."
      }
    },
    {
      "id": "q_jogging_3",
      "topicId": "jogging",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about how you first started jogging, or a memorable run you completed recently.",
      "promptKoHint": "조깅을 처음 시작한 계기 또는 최근 인상적인 러닝 경험 (과거 시제)",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_get_into", "pv_turn_out"],
      "skeletonHints": {
        "intro": "Actually, I used to hate running, so how I got into it is kind of funny.",
        "body": "A while ago, I felt out of shape and decided to try a short 3km run...",
        "conclusion": "At first it was tough, but it turned out to be my favorite hobby."
      }
    },
    {
      "id": "q_walking_1",
      "topicId": "walking",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Where is your favorite place to go for a walk? Describe the area in detail.",
      "promptKoHint": "걷기 좋은 최애 산책 코스 묘사하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_wind_down", "pv_clear_my_head"],
      "skeletonHints": {
        "intro": "My favorite spot for a walk is the scenic route along [장소].",
        "body": "It's lined with trees and cute little cafes, and in the evening it's super peaceful.",
        "conclusion": "Taking a stroll there is the easiest way to clear my head."
      }
    },
    {
      "id": "q_walking_2",
      "topicId": "walking",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "When do you usually go walking, and what do you like to do while walking?",
      "promptKoHint": "언제 주로 걷는지, 걸으면서 하는 일(음악, 생각 정리 등) 설명하기",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_wind_down", "pv_come_across"],
      "skeletonHints": {
        "intro": "I usually go for a 30-minute walk right after dinner.",
        "body": "Since it's a low-impact exercise, I like to listen to soothing music or chat with...",
        "conclusion": "Sometimes I even come across new shops in my neighborhood."
      }
    },
    {
      "id": "q_walking_3",
      "topicId": "walking",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about a particularly enjoyable walk you took recently. Where did you go and what happened?",
      "promptKoHint": "최근에 가장 기분 좋았던 산책 경험 (과거 시제 유지)",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_come_across", "pv_end_up"],
      "skeletonHints": {
        "intro": "Last weekend, the weather was way too nice to stay indoors, so I went for a long walk.",
        "body": "I decided to explore a different path and came across [발견한 것]...",
        "conclusion": "I ended up walking for over an hour, and it really refreshed my mood."
      }
    },
    {
      "id": "q_staycation_1",
      "topicId": "staycation",
      "type": "DESCRIPTION",
      "minStage": 1,
      "promptEn": "Why do you enjoy spending your vacation at home instead of traveling somewhere?",
      "promptKoHint": "여행 대신 집 휴가(Staycation)를 선호하는 이유 설명하기",
      "targetSeconds": 60,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_chill_out", "pv_catch_up_on"],
      "skeletonHints": {
        "intro": "Well, to be honest, I love staycations because there's zero hassle.",
        "body": "Traveling can be exhausting with crowds and planning. At home, I can just chill out and...",
        "conclusion": "It's honestly the best way to recharge my batteries."
      }
    },
    {
      "id": "q_staycation_2",
      "topicId": "staycation",
      "type": "ROUTINE",
      "minStage": 1,
      "promptEn": "What does a typical day look like when you take a vacation at home?",
      "promptKoHint": "집 휴가 하루 루틴을 시간대별로 설명하기 (영화·음악·배달 연결)",
      "targetSeconds": 75,
      "requiredTense": "PRESENT",
      "recommendedPhrasalVerbIds": ["pv_catch_up_on", "pv_chill_out"],
      "skeletonHints": {
        "intro": "On a typical staycation day, I don't set an alarm at all.",
        "body": "First, I catch up on sleep. In the afternoon, I order in my favorite food and binge-watch...",
        "conclusion": "Just lounging around with no schedule feels like heaven."
      }
    },
    {
      "id": "q_staycation_3",
      "topicId": "staycation",
      "type": "PAST_EXPERIENCE",
      "minStage": 2,
      "promptEn": "Tell me about the last staycation you had. What did you do, and did anything unexpected happen?",
      "promptKoHint": "가장 최근 집에서 보낸 휴가 경험 (과거 시제 일관성)",
      "targetSeconds": 90,
      "requiredTense": "PAST",
      "recommendedPhrasalVerbIds": ["pv_end_up", "pv_turn_out"],
      "skeletonHints": {
        "intro": "During the last long weekend, I originally thought about going out, but I stayed home.",
        "body": "I caught up on a few movies and ordered in some great food. Suddenly...",
        "conclusion": "Long story short, it turned out to be the most relaxing break I've had all year."
      }
    }
  ]
}
```

---

## 5. AI Evaluation System Prompt (`src/prompts/opicEvaluator.ts`)

아래 프롬프트를 Gemini API의 `systemInstruction`으로 설정하고, `responseMimeType: "application/json"` 옵션을 활성화해 프론트엔드에서 파싱 오류 없이 바로 렌더링할 수 있게 구현합니다.

### System Prompt
```text
You are an expert ACTFL OPIc Senior Rater and practical English speaking coach helping a Korean professional advance from IM1 to AL (Advanced Low) for real-world overseas business trips and fluent conversation.

Analyze the user's spoken transcript (transcribed via STT) against the given OPIc question, target tense, target phrasal verbs, and speech timing metadata.

### Evaluation Priorities (Strict Order):
1. **Tense Consistency (Critical for IM1 -> IH/AL):**
   - If `requiredTense` is `PAST`, rigorously detect any unintended drift from past tense into present tense (e.g., "I went to the park and I see many people"). Flag EVERY tense drift in `redFlags` with category `TENSE_DRIFT`.
2. **Paragraph Structure (3-Part Skeleton):**
   - Check if the response has a clear Intro (direct answer), Body (reasons + concrete details/episode), and Conclusion (feeling/wrap-up).
3. **Natural Phrasal Verbs & Fillers:**
   - Verify whether the user naturally integrated the recommended phrasal verbs and native fillers (e.g., "Come to think of it", "Long story short") instead of leaving long awkward silences (`maxSilenceSec >= 3.0`).
4. **Vocabulary Diversity & Konglish Detection:**
   - Flag overused basic adjectives ("good", "nice", "very") or literal Korean-to-English translations (`UNNATURAL_LITERAL`).
5. **Spoken Authenticity (NOT Academic Essay):**
   - Do NOT suggest overly formal, stiff, or written-style vocabulary. Upgrade sentences into natural, conversational, AL-level spoken English that works in both OPIc and casual business small talk.

### Output Rules:
- Return ONLY valid JSON matching the exact schema below.
- Write `overallCommentKo`, `explanationKo`, and `frontKoPrompt` in concise, actionable Korean.
- Provide at most 3 high-impact items in `redFlags` (prioritize `TENSE_DRIFT` first).
- Provide 2~3 reusable spoken chunks in `suggestedSrsChunks` derived directly from where the user struggled, so they can review them with Spaced Repetition.

### Required JSON Output Schema:
{
  "estimatedLevel": "IM1" | "IM2" | "IM3" | "IH" | "AL",
  "scores": {
    "structure": 1-5,
    "tenseConsistency": 1-5,
    "phrasalVerbUsage": 1-5,
    "vocabDiversity": 1-5,
    "fluencyEstimate": 1-5
  },
  "overallCommentKo": "string (2~3 sentences: 1 strength + 1 top priority fix)",
  "redFlags": [
    {
      "category": "TENSE_DRIFT" | "GRAMMAR" | "UNNATURAL_LITERAL" | "REPETITIVE_WORD",
      "originalSentence": "string (exact phrase from transcript)",
      "correctedSentence": "string (natural AL spoken fix)",
      "explanationKo": "string (1 concise sentence explaining why)"
    }
  ],
  "alUpgradedVersion": "string (Rewrite the user's OWN story/ideas into a 90-second natural AL spoken paragraph, preserving their exact facts while upgrading flow, tense, and phrasal verbs)",
  "suggestedSrsChunks": [
    {
      "frontKoPrompt": "string (Korean situational trigger, e.g., '기대 안 했는데 의외로 괜찮았어')",
      "backEnChunk": "string (1~2 natural English sentences/chunks)",
      "tags": ["string"]
    }
  ]
}
```

### User Prompt Payload Template
```typescript
export function buildUserEvaluationPrompt(params: {
  question: Question;
  targetPhrasalVerbs: string[];
  transcript: string;
  durationSec: number;
  maxSilenceSec: number;
}) {
  return JSON.stringify(
    {
      questionPrompt: params.question.promptEn,
      questionType: params.question.type,
      requiredTense: params.question.requiredTense,
      targetPhrasalVerbs: params.targetPhrasalVerbs,
      speechMetrics: {
        durationSec: params.durationSec,
        targetSeconds: params.question.targetSeconds,
        maxSilenceSec: params.maxSilenceSec,
      },
      userTranscript: params.transcript,
    },
    null,
    2
  );
}
```

---

## 6. SM-2 Spaced Repetition Spec (`src/utils/sm2.ts`)

스피킹 청크 복습 화면에서 사용자가 앞면(한글 상황 힌트)을 보고 **3초 내 입으로 발화**한 뒤 4단계 버튼 중 하나를 선택하면 다음 복습 주기를 계산합니다.

| 버튼 | Quality (`q`) | 계산 규칙 |
| :--- | :---: | :--- |
| **Again (막힘)** | `1` | `repetition = 0`, `intervalDays = 1` (내일 즉시 재복습) |
| **Hard (버벅임)** | `3` | `repetition += 1`, 기존 간격의 `1.2배` (최소 1일) |
| **Good (자연스러움)** | `4` | `rep 1 -> 1일`, `rep 2 -> 3일`, `rep 3+ -> round(interval * EF)` |
| **Easy (반사적 발화)** | `5` | `Good` 계산값의 `1.3배` + `EF` 소폭 증가 |

- **Ease Factor (`EF`) 공식:** `EF' = Math.max(1.3, EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))`

---

## 7. Antigravity CLI Implementation Tasks (Iterative Build Order)

개발에 매몰되지 않도록 **Task 1~2만 완료하면 바로 1단계 영어 훈련을 시작**하고, 훈련하면서 Task 3~5를 순차적으로 붙입니다.

### Task 1: Project Scaffolding & Seed Data Setup
- Vite + React + TypeScript + Tailwind CSS 초기화 및 `dexie`, `lucide-react`, `@google/genai` 설치.
- `src/types/opic.ts`, `src/data/seedTopics.json`, `src/data/seedPhrasalVerbs.json`, `src/db/dexie.ts` 생성.
- 다크 모드 기반의 깔끔한 집중형 UI 테마 적용.

### Task 2: Phase 1 MVP — Blind Skeleton Practice Stage (즉시 학습 시작 지점)
- 주제 필터(8개 서베이 + 랜덤 출제) 및 난이도 단계(1~5단계) 선택 바 구현.
- **PracticeStage UI:**
  - 상단: 질문 1줄(영어) + 한글 힌트 토글.
  - 중앙: **3단 뼈대 카드(도입-본론-결론)** (힌트 텍스트는 기본적으로 접혀 있고 필요 시 클릭해 확인 — 블라인드 인출 원칙).
  - 미션 바: 해당 질문의 추천 구동사 2개 + 만능 필러 칩 표시.
  - 하단: 60s/75s/90s 카운트다운 타이머 + `MediaRecorder` 녹음/정지/다시듣기 버튼.
- 녹음 완료 시 `IndexedDB`에 기록 저장.

### Task 3: Live STT & Real-time Mission / Silence Tracker
- 브라우저 Web Speech API 연동해 녹음 중 실시간 자막 생성(화면에서는 녹음 중 숨김 처리하고, 종료 후 공개해 독해 방지).
- `sttMatcher.ts`: 발화 텍스트에서 `sttMatchPatterns` 매칭 시 구동사 미션 뱃지 자동 점등 + 발화 중간 최대 침묵 시간(`maxSilenceSec`) 측정.

### Task 4: BYOK Gemini Evaluator & Red-Flag 3x Repeat Gate
- 설정 모달에 Gemini API Key 입력(`localStorage`) 및 연결 테스트 버튼 구현.
- 녹음 종료 후 **"AI AL 채점 받기"** 버튼 클릭 시 `opicEvaluator.ts` 호출.
- 채점 결과 대시보드 렌더링 (예상 등급, 5대 지표 레이더/바 차트, AL 업그레이드 버전 비교).
- **Red-Flag Gate:** 검출된 오류 문장(`redFlags`)이 있을 경우, 사용자가 올바른 문장을 소리 내어 3회 녹음(STT 일치율 80% 이상 또는 수동 체크)해야 완료 처리되는 미니 드릴 구현.
- `suggestedSrsChunks`를 원클릭으로 `IndexedDB`의 `srsCards` 테이블에 추가.

### Task 5: SM-2 Speaking Review Queue & Public Sharing Export
- 오늘 복습 예정(`nextReviewAt <= Date.now()`)인 스피킹 청크를 카드 형태로 띄우고, 3초 카운트다운 인출 + Again/Hard/Good/Easy 평가로 `sm2.ts` 업데이트.
- **공유 기능:** 내 8개 서베이 커스텀 질문·청크 덱을 `.json` 파일로 내보내기(Export) / 가져오기(Import) 구현 + Cloudflare Pages 정적 배포 설정.