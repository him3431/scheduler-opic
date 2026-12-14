# SPEC: 한국어 개념 우회 말하기 & 4회 반복 훈련 모듈 (`scheduler-opic` 확장)

## 1. 개요 및 통합 원칙
`scheduler-opic`의 기존 **로컬 퍼스트 PWA 아키텍처(React 18, TypeScript 5.8, Tailwind CSS v4, Dexie.js v4 / IndexedDB, lucide-react)** 위에 한국어 화자의 발화 병목(어휘적 공백 및 개념 전이로 인한 절 중간 휴지)을 해소하는 훈련 모듈을 통합한다.

### 기존 아키텍처와의 정합성 원칙
- **기존 데이터 재사용 (`src/data/index.ts`)**: `src/types/opic.ts`의 타입 정의와 `src/data/index.ts`에서 제공하는 **8개 서베이 주제(`SEED_TOPICS`)**, **48개 질문(`SEED_QUESTIONS`: 묘사·루틴·과거 경험·롤플레이 11/12번·비교/이슈 각 8개)**, **만능 구동사 10개(`SEED_PHRASAL_VERBS`)**, **3단 뼈대 패턴 6종(`SEED_SKELETON_TEMPLATES`)**을 4회 반복 훈련의 입력 소스로 직접 연결한다.
- **Dexie.js 스키마 안전한 마이그레이션 (`src/db/database.ts`)**: 현재 `OpicTrainerDatabase`(`OpicALTrainerDB`)의 최신 버전은 **`version(3)`**이며 `sessions`와 `appState` 두 테이블을 운용 중이다. 기존 테이블의 인덱스와 저장된 데이터를 훼손하지 않도록 **`version(4)`**에서 기존 두 테이블 정의를 그대로 유지한 채 신규 테이블 2개를 추가한다.
- **타임스탬프 및 타입 규칙 통일**: 기존 `PracticeSession`, `PersistedAppStateRecord` 등과 동일하게 모든 시각 필드는 `Date.now()` 기반 **`number` (Unix ms)**로 통일하고, 주제 ID는 `SurveyCategoryId` (`'movie' | 'park' | 'cafe' | 'music' | 'bicycle' | 'jogging' | 'walking' | 'staycation'`)를 사용한다.
- **오디오 저장 정책 및 이중화 보호**: 기존 `useAudioRecorder`(`src/hooks/useAudioRecorder.ts`)로 생성한 `audioBlob`·`mimeType`을 IndexedDB에 저장하는 방식을 통일하되, 4회 반복 세션은 용량 관리를 위해 **Round 1과 최종 Round(Round 4) 오디오만 영구 저장**한다. 오디오 Blob을 제외한 메타데이터는 기존 `src/utils/backup.ts`(JSON 백업/복원)와 `src/utils/persistenceGuard.ts` 흐름에 맞춰 보호한다.

---

## 2. 핵심 연습 전략 및 기존 기능 결합

### 모드 A: 30초 사전 금지 우회 드릴 (`ParaphraseDrill`)
- **목표**: 한국어 압축 표현을 1:1 번역하려다 멈추는 습관을 끊고, 30초 안에 쉬운 영어 개념으로 우회 설명하는 순발력 훈련.
- **2단계 힌트 구조** (기본 접힘 상태):
  1. **공식 1 — 감정 1단어 + 이유**: 기본 감정(`frustrated`, `disappointed`, `awkward`, `relieved`, `annoyed`, `proud`) + `because / when`
  2. **공식 2 — 형용사 → 동사 장면화**: 추상 상태어 대신 "누가 어떤 행동을 하는지" 구체적 동작으로 묘사
- **서베이 주제 연계**: 각 한국어 표현 카드에 기존 `SurveyCategoryId[]`를 매핑해, 필터링 및 오늘 학습 주제와 관련된 표현부터 연습할 수 있게 한다.

### 모드 B: 4회 반복 스토리텔링 (`RepetitionLoop`)
- **목표**: 같은 OPIc 질문에 4회 연속 응답하며 절 중간 휴지를 줄이고, 1회차에 막힌 한국어 표현을 영어식 덩어리(Chunk)로 자동화.
- **워크플로우**:
  - **질문 선택**: `SEED_QUESTIONS` 48개 중 주제(`SEED_TOPICS`) 및 유형(`QuestionCategoryGroup`: `ALL`, `BASIC`, `PAST`, `ROLEPLAY`, `COMPARISON`)으로 필터링해 선택. 기존 `SEED_SKELETON_TEMPLATES` 및 `question.recommendedPhrasalVerbIds`를 보조 가이드로 토글 가능.
  - **Round 1 (자유 발화)**: 1~2분간 끝까지 말하기. 막혀도 멈추지 않고 넘어가기.
  - **Reframing (1분 재포장)**: Round 1 녹음을 짧게 확인하며 막혔던 한국어 표현 1~3개를 입력하고, `[감정+이유]` 또는 `[행동 묘사]` 공식을 골라 영어식 풀이(Chunk)로 변환.
  - **Round 2 ~ 4 (반복 자동화)**: Reframing에서 만든 영어식 풀이를 화면 상단 **Sticky Banner**로 고정한 채 같은 이야기를 3번 연속 발화.
  - **기존 `sessions` 연동**: Round 4 완료 시 사용자가 "학습 기록(`sessions`)에도 반영" 옵션을 켜면 기존 `saveSession()` (`src/db/sessionRepository.ts`)을 호출해 Round 4 기록을 함께 저장하고, 반환된 ID를 `RepetitionSession.linkedSessionId`에 연결한다. 이를 통해 `RoadmapView`의 일일 목표·스트릭·Exit Gate와 `HistoryView`에 자동 반영된다.

### 모드 C: 내 우회 표현 저장소 (`ChunkVault`)
- 현재 앱에는 사용자 정의 스피킹 Chunk 저장 테이블이 아직 없으므로(기존 `CORE_WORDS_1000`·`CORE_SENTENCE_PATTERNS_100`은 정적 시드), `paraphraseChunks` 테이블을 **앱 내 사용자 정의 우회 표현(Chunk) 저장소**로 신설한다.
- 모드 A와 모드 B에서 직접 만든 `[한국어 표현 → 영어식 풀이]`를 `topicId` 및 전략(`emotion_reason` / `action_scene`)별로 검색·필터링·삭제하고, 복습 완료 버튼으로 `reviewCount` 및 `lastReviewedAt`을 갱신한다.

---

## 3. 데이터 모델 및 Dexie.js 스키마 확장

### 3.1 TypeScript 인터페이스 (`src/types/paraphrase.ts`)

```typescript
import type { SurveyCategoryId } from './opic';

export type ParaphraseStrategy = 'emotion_reason' | 'action_scene';

/** 30초 우회 드릴용 시드 카드 */
export interface KoreanPromptCard {
  id: string;
  koreanExpression: string;           // 예: "섭섭하다"
  contextHint: string;                // 예: "기대했던 만큼 상대가 신경 써주지 않았을 때"
  topicIds: SurveyCategoryId[];       // SEED_TOPICS의 실제 ID (예: ['cafe', 'movie'])
  hints: {
    emotionReason: string;
    actionScene: string;
  };
  sampleChunks: string[];
  linkedPhrasalVerbIds?: string[];    // SEED_PHRASAL_VERBS의 ID (예: ['pv_clear_my_head'])
}

/** 사용자가 직접 생성·저장한 우회 표현 (Chunk Vault) */
export interface ParaphraseChunk {
  id?: number;                        // Dexie auto-increment
  koreanExpression: string;
  englishParaphrase: string;
  strategy: ParaphraseStrategy;
  topicId?: SurveyCategoryId | (string & {});
  questionId?: string;                // SEED_QUESTIONS의 ID
  sourceMode: 'drill_30s' | 'repeat_4x';
  createdAt: number;                  // Unix timestamp (ms)
  reviewCount: number;
  lastReviewedAt?: number;            // Unix timestamp (ms)
}

/** 4회 반복 훈련의 개별 회차 데이터 */
export interface RepetitionRound {
  roundNumber: 1 | 2 | 3 | 4;
  durationSec: number;
  fluencyScore?: number;              // 1~5 자가 평가 (절 중간 멈춤 감소 체감도)
  audioBlob?: Blob;                   // 용량 최적화를 위해 Round 1, 4만 영구 저장
  mimeType?: string;
}

/** 4회 반복 스토리텔링 세션 */
export interface RepetitionSession {
  id?: number;                        // Dexie auto-increment
  questionId: string;                 // SEED_QUESTIONS의 ID 참조
  topicId: SurveyCategoryId | (string & {});
  stuckPhrases: Array<{
    korean: string;
    englishReframe: string;
    strategy: ParaphraseStrategy;
  }>;
  rounds: RepetitionRound[];
  linkedSessionId?: number;           // saveSession()으로 생성된 sessions.id 연결 시 사용
  memo?: string;
  createdAt: number;                  // Unix timestamp (ms)
}
```

### 3.2 Dexie.js 버전 업그레이드 전략 (`src/db/database.ts`)
현재 `OpicTrainerDatabase`의 최신 스키마는 `version(3)`이다. **`version(4)` 추가 시 기존 `sessions`(with `questionType`)와 `appState` 테이블 정의를 반드시 그대로 유지**해야 한다(`appState`를 누락하면 Dexie가 기존 이중화 백업 테이블을 삭제함).

```typescript
import Dexie, { type EntityTable } from 'dexie';
import type { PracticeSession } from '../types/opic';
import type { ParaphraseChunk, RepetitionSession } from '../types/paraphrase';

export class OpicTrainerDatabase extends Dexie {
  sessions!: EntityTable<PracticeSession, 'id'>;
  appState!: EntityTable<PersistedAppStateRecord, 'key'>;
  paraphraseChunks!: EntityTable<ParaphraseChunk, 'id'>;
  repetitionSessions!: EntityTable<RepetitionSession, 'id'>;

  constructor(dbName = 'OpicALTrainerDB') {
    super(dbName);
    // ... 기존 version(1), version(2), version(3) 유지 ...

    // v4: 우회 말하기 Chunk 저장소 및 4회 반복 훈련 세션 테이블 추가
    this.version(4).stores({
      sessions:
        '++id, questionId, topicId, questionType, createdAt, selfCheckPassed',
      appState: 'key, updatedAt',
      paraphraseChunks:
        '++id, topicId, questionId, strategy, sourceMode, createdAt',
      repetitionSessions: '++id, questionId, topicId, createdAt',
    });
  }
}
```

신규 테이블의 CRUD는 기존 `src/db/sessionRepository.ts` 패턴에 맞춰 `src/db/paraphraseRepository.ts`로 분리한다.

### 3.3 백업/복원 및 영속성 연계 (`src/utils/backup.ts`)
- `PracticeBackupPayload`의 스키마를 `version: 3`으로 확장하되 기존 v1/v2 백업 파일과의 하위 호환성을 유지한다.
- 내보내기/가져오기 시 `paraphraseChunks`와 `repetitionSessions`(오디오 Blob 제외한 메타데이터)를 선택적 필드로 포함하고, 중복 방지 키(`createdAt + koreanExpression` 등)로 안전하게 병합한다.

### 3.4 초기 시드 데이터 (`src/data/koreanPrompts.ts`)
기존 8개 서베이 주제(`movie`, `park`, `cafe`, `music`, `bicycle`, `jogging`, `walking`, `staycation`)와 바로 연결할 수 있는 12개 표현으로 구성한다.

| ID | 한국어 표현 | 매핑 `topicIds` (`SurveyCategoryId`) | 연관 구동사 ID (`SEED_PHRASAL_VERBS`) | 영어식 풀이 예시 (Chunk) |
|---|---|---|---|---|
| `kp-01` | 가성비 좋다 | `cafe`, `staycation` | `pv_check_out` | `You get a lot for what you pay.` |
| `kp-02` | 힐링되다 | `park`, `walking`, `music` | `pv_clear_my_head`, `pv_wind_down` | `It helps me clear my head and forget about stress.` |
| `kp-03` | 뿌듯하다 | `jogging`, `bicycle` | `pv_work_out` | `I felt really proud of myself because I finished it on time.` |
| `kp-04` | 번거롭다 | `cafe`, `staycation` | `pv_end_up` | `It takes too many steps and wastes a lot of time.` |
| `kp-05` | 답답하다 | `movie`, `jogging`, `staycation` | `pv_clear_my_head` | `It's frustrating because there's nothing I can do.` |
| `kp-06` | 섭섭하다 | `movie`, `cafe` | `pv_turn_out` | `I felt a bit disappointed because I expected more.` |
| `kp-07` | 눈치 없다 | `cafe`, `movie` | - | `He never notices when people are uncomfortable.` |
| `kp-08` | 눈치 보다 | `cafe`, `park` | - | `I always check people's mood before I say anything.` |
| `kp-09` | 찝찝하다 | `movie`, `staycation` | `pv_turn_out` | `Something still feels off about it.` |
| `kp-10` | 어이없다 | `movie`, `cafe` | `pv_end_up` | `I couldn't believe it. It didn't make any sense.` |
| `kp-11` | 뻘쭘하다 / 민망하다 | `cafe`, `park` | `pv_end_up` | `It was super awkward when nobody laughed.` |
| `kp-12` | 정들다 | `park`, `cafe`, `walking` | `pv_chill_out`, `pv_get_into` | `I spent so much time there that I don't want to leave.` |

---

## 4. UI/UX 구성 (Tailwind CSS v4 기반)

기존 `scheduler-opic`의 레이아웃·다크/라이트 모드(`dark:` 클래스)·타이포그래피·`useAudioRecorder` 훅을 재사용한다.

1. **진입 탭 (`src/App.tsx`)**:
   - `TabId`에 `'paraphrase'`를 추가하고 `NAV_TABS`에 `우회 말하기` 탭을 배치한다(모바일 `shortKo: '우회'`, 아이콘: `lucide-react` `Repeat` 등).
   - **모바일 하단 네비게이션 바 대응**: 현재 `App.tsx`의 모바일 하단 바는 `grid-cols-5`로 고정되어 있으므로, 6탭 확장 시 `grid-cols-6`으로 변경하고 아이콘·텍스트 간격을 점검한다.
   - `ParaphraseView` 내부 상단에 3개 세그먼트 탭 배치: `30초 드릴` / `4회 반복` / `내 표현함`.
2. **30초 우회 드릴 뷰 (`ParaphraseDrill`)**:
   - 상단: 서베이 주제 필터 칩 (`전체` + `SEED_TOPICS` 8개).
   - 중앙 카드: 한국어 표현 + 상황 힌트 + 30초 카운트다운 프로그레스 바.
     - 참고: 기존 `usePracticeTimer`(`src/hooks/usePracticeTimer.ts`)는 `PracticeTargetSeconds = 60 | 75 | 90`으로 제한되어 있으므로, 30초를 허용하도록 타입을 확장(`30 | 60 | 75 | 90`)하거나 별도 카운트다운 타이머로 처리한다.
   - 녹음 컨트롤: 기존 `useAudioRecorder` 훅을 그대로 재사용(녹음·정지·다시 듣기·Wake Lock 포함).
   - 하단 아코디언(기본 닫힘): `[감정+이유 공식]`, `[행동 묘사 공식]`, `[예시 Chunk]` (+ 연관 만능 구동사 뱃지).
   - 저장 바: 내가 만든 영어식 풀이 1줄 입력 + 전략 선택 → `paraphraseChunks` 테이블 저장.
3. **4회 반복 스토리텔링 뷰 (`RepetitionLoop`)**:
   - 상단 스텝퍼: `Round 1` → `재포장` → `Round 2` → `Round 3` → `Round 4`.
   - **질문 선택 및 Round 1**: `SEED_QUESTIONS` 질문 선택기(주제/유형 필터 + 랜덤 추천) + 3단 뼈대/추천 구동사 토글 + 타이머 + `useAudioRecorder` 녹음.
   - **재포장(Reframing)**: Round 1 녹음 재생바 + 막힌 한국어 표현 입력(1~3개) + 전략 라디오(`감정+이유` / `행동 묘사`) + 영어식 풀이 입력 → `paraphraseChunks` 자동 저장 체크박스(기본 ON).
   - **Round 2 ~ 4**: 상단 **Sticky Banner**에 재포장한 영어식 풀이를 고정 노출. 회차별 발화 시간 자동 측정 및 자가 평가(1~5점). Round 2·3 오디오는 저장하지 않고 메모리 해제, Round 1·4 오디오만 유지.
   - **완료 요약 카드**: Round 1~4 발화 시간 변화 바 차트, Round 1 vs Round 4 오디오 비교 재생 버튼, `repetitionSessions` 저장 + `sessions` 연동 저장 옵션(`saveSession()` 호출).
4. **내 표현함 뷰 (`ChunkVault`)**:
   - 주제별·전략별 필터, 키워드 검색(한글/영어), 복습 카운트 증가(`+1 복습`), 삭제 기능.

---

## 5. 구현 지침 (Agent Instructions)

### Step 0: 코드베이스 사전 확인
구현 전 아래 실제 파일을 기준으로 심볼명과 시그니처를 확인한다:
1. `src/types/opic.ts`: `SurveyCategoryId`, `Question`, `QuestionCategoryGroup`, `PracticeSession`, `DailyMissionAction`.
2. `src/data/index.ts`: `SEED_TOPICS`, `SEED_QUESTIONS`, `SEED_PHRASAL_VERBS`, `SEED_SKELETON_TEMPLATES`.
3. `src/db/database.ts` & `src/db/sessionRepository.ts`: `OpicTrainerDatabase` v3 정의(`sessions`, `appState`)와 `saveSession()`.
4. `src/hooks/useAudioRecorder.ts` & `src/hooks/usePracticeTimer.ts`: 오디오 녹음 및 타이머 훅 인터페이스.
5. `src/App.tsx`: `TabId`, `NAV_TABS`, 모바일 하단 바 `grid-cols-5` 레이아웃.

### Step 1: 단계별 구현 순서
- **Phase 1 (데이터 & DB)**: `src/types/paraphrase.ts`, `src/data/koreanPrompts.ts`, `src/db/paraphraseRepository.ts` 생성 + `src/db/database.ts` v4 업그레이드(`sessions`, `appState` 유지 + `paraphraseChunks`, `repetitionSessions` 추가).
- **Phase 2 (30초 우회 드릴)**: `ParaphraseDrill` 구현 — 주제 필터, 30초 카운트다운, `useAudioRecorder` 연동, 2단계 힌트 아코디언, `paraphraseChunks` 저장.
- **Phase 3 (4회 반복 루프)**: `RepetitionLoop` 구현 — `SEED_QUESTIONS` 질문 선택기, 5단계 위자드(Round 1 → Reframing → Round 2~4 Sticky Banner → 완료 비교 리포트), Round 1/4 오디오 Blob 저장 및 선택적 `saveSession()` 연동.
- **Phase 4 (내 표현함, 네비게이션 & 백업 연동)**: `ChunkVault` 구현, `src/App.tsx`에 `paraphrase` 탭 및 `grid-cols-6` 적용, `src/utils/backup.ts` v3 확장(하위 호환), 필요 시 `RoadmapView` 일일 현황에 우회 말하기 완료 요약 표시.

### Step 2: 제약 및 주의사항
- 외부 유료 API 의존성 없이 100% 브라우저 로컬 환경(IndexedDB)에서 동작할 것.
- Dexie.js `version(4)` 마이그레이션 시 기존 `sessions`의 `questionType` 인덱스와 `appState` 테이블을 절대 누락하지 말 것.
- 오디오 비교 재생(Round 1 vs Round 4) 시 생성한 `URL.createObjectURL`은 컴포넌트 언마운트 또는 세션 전환 시 반드시 `URL.revokeObjectURL`로 해제할 것.
- 모바일(세로 화면)에서 상단 헤더(`sticky top-0 z-20`), Sticky Banner, 하단 고정 네비게이션 바(`fixed bottom-0 z-30`)가 녹음 버튼과 겹치지 않도록 `top` 오프셋과 하단 여백을 Tailwind 반응형으로 조정할 것.

---

## 6. 검증 체크리스트 (Acceptance Criteria)
- [ ] Dexie.js `version(4)` 업그레이드 후 기존 `sessions` 및 `appState` 데이터가 그대로 유지되고 콘솔 에러가 없는가?
- [ ] `30초 우회 드릴`에서 기존 8개 서베이 주제 필터링, 30초 타이머, `useAudioRecorder` 녹음/재생, 힌트 토글, `paraphraseChunks` 저장이 정상 동작하는가?
- [ ] `4회 반복 스토리텔링`에서 `SEED_QUESTIONS` 48개 질문을 불러와 Round 1 → 재포장 → Round 2~4(Sticky Banner 고정) → Round 1 vs 4 오디오 비교 재생 및 선택적 `sessions` 연동까지 완주되는가?
- [ ] 새로고침 후에도 IndexedDB에 저장된 `paraphraseChunks`와 `repetitionSessions`가 유지되며, JSON 백업/복원(v2 하위 호환 포함)이 정상 동작하는가?
- [ ] 모바일 세로 뷰포트에서 6개 하단 탭 바, Sticky Banner, 녹음 컨트롤이 겹치거나 잘리지 않는가?
- [ ] `npm run build` (`tsc --noEmit && vite build`)가 에러 없이 통과하는가?
