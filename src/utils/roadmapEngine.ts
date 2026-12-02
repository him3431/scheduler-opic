import { SEED_QUESTIONS, SEED_TOPICS } from '../data';
import {
  DAILY_WARMUP_TARGET_ITEMS,
  createEmptyDailyMissionProgress,
  type DailyMissionProgress,
} from './dailyMissionProgress';
import type {
  DailyActivityCell,
  DailyMissionItem,
  EstimatedOpicLevel,
  ExamPlanSettings,
  ExitGateCriterion,
  PracticePreset,
  PracticeSession,
  Question,
  QuestionCategoryGroup,
  QuestionType,
  RoadmapStepId,
  RoadmapStepProgress,
} from '../types/opic';

const CORE_TOPIC_IDS = new Set<string>(SEED_TOPICS.map((t) => t.id));
const QUESTION_MAP = new Map<string, Question>(
  SEED_QUESTIONS.map((q) => [q.id, q]),
);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 로컬 타임존 기준 Date 객체를 YYYY-MM-DD 문자열로 변환합니다.
 */
export function formatDateYmd(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * YYYY-MM-DD 문자열을 로컬 자정(00:00:00) Date로 파싱합니다.
 */
export function parseDateYmd(ymd: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day);
}

export function addDaysYmd(ymd: string, days: number): string {
  const base = parseDateYmd(ymd);
  base.setDate(base.getDate() + days);
  return formatDateYmd(base);
}

export function addMonthsYmd(ymd: string, months: number): string {
  const base = parseDateYmd(ymd);
  const originalDay = base.getDate();
  base.setMonth(base.getMonth() + months);
  // 말일 오버플로우 보정 (예: 10월 31일 + 4개월 -> 2월 말일)
  if (base.getDate() !== originalDay) {
    base.setDate(0);
  }
  return formatDateYmd(base);
}

/**
 * startYmd부터 endYmd까지의 일수 차이(end - start)를 정수로 반환합니다.
 */
export function diffDaysYmd(startYmd: string, endYmd: string): number {
  const a = parseDateYmd(startYmd);
  const b = parseDateYmd(endYmd);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / DAY_MS);
}

export function formatShortDateKo(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return ymd;
  return `${match[1]}.${match[2]}.${match[3]}`;
}

export function createDefaultExamPlan(now = new Date()): ExamPlanSettings {
  const startDate = formatDateYmd(now);
  const targetExamDate = addMonthsYmd(startDate, 4);
  return {
    startDate,
    targetExamDate,
    currentBaseline: 'IM1',
    targetLevel: 'AL',
    dailyGoalSessions: 3,
  };
}

export function matchesCategoryGroup(
  type: QuestionType,
  group: QuestionCategoryGroup,
): boolean {
  switch (group) {
    case 'ALL':
      return true;
    case 'BASIC':
      return type === 'DESCRIPTION' || type === 'ROUTINE';
    case 'PAST':
      return type === 'PAST_EXPERIENCE';
    case 'ROLEPLAY':
      return type === 'ROLEPLAY_ASK' || type === 'ROLEPLAY_PROBLEM';
    case 'COMPARISON':
      return type === 'COMPARISON_ISSUE';
  }
}

export type PaceStatus = 'ahead' | 'on_track' | 'behind';

export interface RoadmapSummary {
  todayYmd: string;
  totalDays: number;
  elapsedDays: number;
  dDay: number;
  dDayLabel: string;
  currentWeek: number;
  totalWeeks: number;
  scheduleProgressPercent: number;
  overallAchievementPercent: number;
  paceStatus: PaceStatus;
  paceLabelKo: string;
  estimatedReadinessLevel: EstimatedOpicLevel;
  nextLevelLabel: string;
  pointsToNextLevel: number;
  scheduledStepId: RoadmapStepId;
  focusStepId: RoadmapStepId;
  steps: RoadmapStepProgress[];
  dailyMissions: DailyMissionItem[];
  // 스트릭 및 활동 통계
  currentStreakDays: number;
  longestStreakDays: number;
  practicedToday: boolean;
  todaySessionCount: number;
  todayPassedCount: number;
  todayDurationSec: number;
  isDailyGoalMet: boolean;
  totalSessions: number;
  totalPassedSessions: number;
  totalDurationSec: number;
  uniqueQuestionsPassed: number;
  activityHeatmap28: DailyActivityCell[];
}

function resolveSessionType(session: PracticeSession): QuestionType | undefined {
  if (session.questionType) return session.questionType;
  return QUESTION_MAP.get(session.questionId)?.type;
}

function buildCriterion(
  id: string,
  labelKo: string,
  current: number,
  target: number,
  unit: string,
): ExitGateCriterion {
  const safeTarget = Math.max(1, target);
  const safeCurrent = Math.max(0, current);
  return {
    id,
    labelKo,
    current: safeCurrent,
    target: safeTarget,
    unit,
    passed: safeCurrent >= safeTarget,
  };
}

function computeCriteriaCompletionPercent(
  criteria: readonly ExitGateCriterion[],
): number {
  if (criteria.length === 0) return 0;
  const sum = criteria.reduce((acc, item) => {
    return acc + Math.min(1, item.current / item.target);
  }, 0);
  return Math.round((sum / criteria.length) * 100);
}

function pickRecommendedQuestion(
  categoryGroup: QuestionCategoryGroup,
  passedQuestionIds: ReadonlySet<string>,
): Question {
  const pool = SEED_QUESTIONS.filter((q) =>
    matchesCategoryGroup(q.type, categoryGroup),
  );
  const unpassed = pool.filter((q) => !passedQuestionIds.has(q.id));
  if (unpassed.length > 0) {
    return unpassed[0];
  }
  return pool[0] ?? SEED_QUESTIONS[0];
}

export function computeRoadmapSummary(params: {
  plan: ExamPlanSettings;
  sessions: readonly PracticeSession[];
  memorizedWordCount: number;
  memorizedPatternCount: number;
  dailyProgress?: DailyMissionProgress;
  now?: Date;
}): RoadmapSummary {
  const {
    plan,
    sessions,
    memorizedWordCount,
    memorizedPatternCount,
    dailyProgress,
  } = params;
  const now = params.now ?? new Date();
  const todayYmd = formatDateYmd(now);

  // 1. 시험일 타임라인 계산 (최소 4일 보장)
  const rawTotalDays = diffDaysYmd(plan.startDate, plan.targetExamDate);
  const totalDays = Math.max(4, rawTotalDays);
  const effectiveEndYmd =
    rawTotalDays >= 4 ? plan.targetExamDate : addDaysYmd(plan.startDate, 4);

  const rawElapsed = diffDaysYmd(plan.startDate, todayYmd);
  const elapsedDays = Math.min(totalDays, Math.max(0, rawElapsed));
  const dDay = diffDaysYmd(todayYmd, effectiveEndYmd);
  const dDayLabel =
    dDay > 0 ? `D-${dDay}` : dDay === 0 ? 'D-Day' : `D+${Math.abs(dDay)}`;

  const totalWeeks = Math.max(1, Math.ceil(totalDays / 7));
  const currentWeek = Math.min(
    totalWeeks,
    Math.max(1, Math.floor(elapsedDays / 7) + 1),
  );
  const scheduleProgressPercent = Math.min(
    100,
    Math.max(0, Math.round((elapsedDays / totalDays) * 100)),
  );

  // 2. 일자별 버킷 및 스트릭 집계
  const dayBuckets = new Map<
    string,
    { count: number; passedCount: number; durationSec: number; memoCount: number }
  >();

  let basicPassedCount = 0;
  let pastPassedCount = 0;
  let roleplayPassedCount = 0;
  let comparisonPassedCount = 0;
  let blindPassedCount = 0;
  let totalPassedSessions = 0;
  let totalDurationSec = 0;

  const coreTopicsPracticed = new Set<string>();
  const pastTopicsPassed = new Set<string>();
  const usedPvSet = new Set<string>();
  const passedQuestionIds = new Set<string>();

  for (const session of sessions) {
    const ymd = formatDateYmd(new Date(session.createdAt));
    const bucket = dayBuckets.get(ymd) ?? {
      count: 0,
      passedCount: 0,
      durationSec: 0,
      memoCount: 0,
    };
    bucket.count += 1;
    bucket.durationSec += session.durationSec;
    if (session.memo && session.memo.trim().length > 0) {
      bucket.memoCount += 1;
    }

    totalDurationSec += session.durationSec;
    if (CORE_TOPIC_IDS.has(session.topicId)) {
      coreTopicsPracticed.add(session.topicId);
    }
    for (const pv of session.usedPhrasalVerbs) {
      usedPvSet.add(pv);
    }

    const qType = resolveSessionType(session);
    if (session.selfCheckPassed) {
      bucket.passedCount += 1;
      totalPassedSessions += 1;
      passedQuestionIds.add(session.questionId);

      if (qType === 'DESCRIPTION' || qType === 'ROUTINE') {
        basicPassedCount += 1;
      } else if (qType === 'PAST_EXPERIENCE') {
        if (session.durationSec >= 60) {
          pastPassedCount += 1;
        }
        if (CORE_TOPIC_IDS.has(session.topicId)) {
          pastTopicsPassed.add(session.topicId);
        }
      } else if (qType === 'ROLEPLAY_ASK' || qType === 'ROLEPLAY_PROBLEM') {
        roleplayPassedCount += 1;
      } else if (qType === 'COMPARISON_ISSUE') {
        comparisonPassedCount += 1;
      }

      if (session.blindListening) {
        blindPassedCount += 1;
      }
    }

    dayBuckets.set(ymd, bucket);
  }

  const mockSprintDays = Array.from(dayBuckets.values()).filter(
    (b) => b.passedCount >= 5,
  ).length;

  const todayBucket = dayBuckets.get(todayYmd) ?? {
    count: 0,
    passedCount: 0,
    durationSec: 0,
    memoCount: 0,
  };
  const practicedToday = todayBucket.count > 0;
  const isDailyGoalMet =
    todayBucket.count >= Math.max(1, plan.dailyGoalSessions);

  // 현재 연속 학습일 (오늘 아직 연습 전이면 어제까지의 연속 기록 유지)
  let currentStreakDays = 0;
  let cursorYmd = practicedToday ? todayYmd : addDaysYmd(todayYmd, -1);
  while ((dayBuckets.get(cursorYmd)?.count ?? 0) > 0) {
    currentStreakDays += 1;
    cursorYmd = addDaysYmd(cursorYmd, -1);
  }

  // 최장 연속 학습일
  const activeDatesSorted = Array.from(dayBuckets.keys()).sort();
  let longestStreakDays = 0;
  let runningStreak = 0;
  let prevDate: string | null = null;
  for (const d of activeDatesSorted) {
    if (prevDate && diffDaysYmd(prevDate, d) === 1) {
      runningStreak += 1;
    } else {
      runningStreak = 1;
    }
    if (runningStreak > longestStreakDays) {
      longestStreakDays = runningStreak;
    }
    prevDate = d;
  }

  // 최근 28일 잔디 데이터 (27일 전 ~ 오늘)
  const activityHeatmap28: DailyActivityCell[] = [];
  for (let offset = 27; offset >= 0; offset -= 1) {
    const cellDate = addDaysYmd(todayYmd, -offset);
    const cellBucket = dayBuckets.get(cellDate);
    activityHeatmap28.push({
      date: cellDate,
      count: cellBucket?.count ?? 0,
      passedCount: cellBucket?.passedCount ?? 0,
      durationSec: cellBucket?.durationSec ?? 0,
      isToday: offset === 0,
    });
  }

  // 3. 4단계 Step 기간 배분 (25% / 30% / 30% / 15%)
  const d1 = Math.max(1, Math.round(totalDays * 0.25));
  const d2 = Math.max(1, Math.round(totalDays * 0.3));
  const d3 = Math.max(1, Math.round(totalDays * 0.3));
  const d4 = Math.max(1, totalDays - d1 - d2 - d3);

  const stepOffsets: {
    stepId: RoadmapStepId;
    startOffset: number;
    duration: number;
  }[] = [
    { stepId: 1, startOffset: 0, duration: d1 },
    { stepId: 2, startOffset: d1, duration: d2 },
    { stepId: 3, startOffset: d1 + d2, duration: d3 },
    { stepId: 4, startOffset: d1 + d2 + d3, duration: d4 },
  ];

  // 오늘 날짜가 속하는 시기(Step) 판별
  let scheduledStepId: RoadmapStepId = 1;
  for (const s of stepOffsets) {
    if (elapsedDays >= s.startOffset) {
      scheduledStepId = s.stepId;
    }
  }

  const step1Criteria: ExitGateCriterion[] = [
    buildCriterion('s1_basic', '묘사·루틴 통과 녹음', basicPassedCount, 12, '회'),
    buildCriterion(
      's1_topics',
      '8개 서베이 주제 경험',
      coreTopicsPracticed.size,
      8,
      '주제',
    ),
    buildCriterion('s1_pv', '실전 사용 구동사', usedPvSet.size, 6, '종'),
    buildCriterion(
      's1_patterns',
      '문장 패턴 암기 체크',
      memorizedPatternCount,
      30,
      '개',
    ),
  ];

  const step2Criteria: ExitGateCriterion[] = [
    buildCriterion(
      's2_past',
      '과거 경험 60초+ 통과',
      pastPassedCount,
      12,
      '회',
    ),
    buildCriterion(
      's2_past_topics',
      '8개 주제 과거 경험 완주',
      pastTopicsPassed.size,
      8,
      '주제',
    ),
    buildCriterion(
      's2_patterns',
      '문장 패턴 누적 암기',
      memorizedPatternCount,
      60,
      '개',
    ),
    buildCriterion(
      's2_words',
      '핵심 단어 누적 암기',
      memorizedWordCount,
      300,
      '단어',
    ),
  ];

  const step3Criteria: ExitGateCriterion[] = [
    buildCriterion(
      's3_rp',
      '롤플레이(11·12번) 통과',
      roleplayPassedCount,
      10,
      '회',
    ),
    buildCriterion(
      's3_comp',
      '비교·이슈(14~15번) 통과',
      comparisonPassedCount,
      8,
      '회',
    ),
    buildCriterion(
      's3_pv_all',
      '만능 구동사 10종 마스터',
      usedPvSet.size,
      10,
      '종',
    ),
  ];

  const step4Criteria: ExitGateCriterion[] = [
    buildCriterion(
      's4_blind',
      '실전 청취(질문 숨김) 통과',
      blindPassedCount,
      15,
      '회',
    ),
    buildCriterion(
      's4_sprint',
      '하루 5문항+ 연속 완주일',
      mockSprintDays,
      3,
      '일',
    ),
    buildCriterion(
      's4_coverage',
      '전체 48문항 중 통과 문항',
      passedQuestionIds.size,
      36,
      '문항',
    ),
  ];

  const rawStepConfigs: {
    stepId: RoadmapStepId;
    titleKo: string;
    subtitleKo: string;
    targetLevelLabel: string;
    actionItemsKo: string[];
    strategyTipKo: string;
    criteria: ExitGateCriterion[];
    preset: Omit<PracticePreset, 'id'>;
  }[] = [
    {
      stepId: 1,
      titleKo: 'Step 1 · 뼈대·구동사 반사화',
      subtitleKo: '스크립트 없이 [도입-본론-결론] 60초 말하기 체화',
      targetLevelLabel: 'IM1 → IM2',
      actionItemsKo: [
        '패턴 힌트를 끄고 8개 서베이 묘사·루틴 16문항을 60초 이상 말하기',
        '녹음마다 배정된 미션 구동사 2개 중 1개 이상 자연스럽게 섞기',
        '막힐 때 침묵 대신 "Well, to be honest," / "On top of that," 필러로 잇기',
      ],
      strategyTipKo:
        '완벽한 문장을 만들려 하지 마세요. 45초 기준선을 끊김 없이 넘기는 입 근육이 최우선입니다.',
      criteria: step1Criteria,
      preset: {
        topicId: 'ALL',
        categoryGroup: 'BASIC',
        targetSeconds: 60,
        blindListening: false,
        stepLabel: 'Step 1 · 묘사·루틴 60초',
      },
    },
    {
      stepId: 2,
      titleKo: 'Step 2 · 과거 시제 고정 & 만능 스토리',
      subtitleKo: '과거 경험(7·10·13번) 90초 발화 & 시제 이탈 제로화',
      targetLevelLabel: 'IM2 → IM3',
      actionItemsKo: [
        '과거 경험 8문항을 90초 타이머로 연습하며 끝까지 과거 동사 유지하기',
        '공원·조깅·걷기·자전거에 공통으로 돌려 쓸 코어 에피소드(돌발 소나기 등) 확정하기',
        '녹음 직후 STT 스크립트와 AI 첨삭 프롬프트로 현재 시제 실수(Tense Drift) 3회 소리 내어 교정하기',
      ],
      strategyTipKo:
        'IH/AL 탈락 원인 1위는 과거 이야기를 하다 현재 시제로 미끄러지는 것입니다. turned out / ended up으로 닫으세요.',
      criteria: step2Criteria,
      preset: {
        topicId: 'ALL',
        categoryGroup: 'PAST',
        targetSeconds: 90,
        blindListening: false,
        stepLabel: 'Step 2 · 과거 경험 90초',
      },
    },
    {
      stepId: 3,
      titleKo: 'Step 3 · 롤플레이 & 비교·이슈 돌파',
      subtitleKo: '11~12번 대안 2개 제시 & 14~15번 과거·현재 대조 정복',
      targetLevelLabel: 'IM3 → IH',
      actionItemsKo: [
        '11번 롤플레이에서 간접 의문문("I was wondering if...") 포함 질문 3~4개 던지기',
        '12번 문제해결에서 사과(과거) 후 실행 가능한 대안 2가지("How about... / If that doesn\'t work out...") 제시하기',
        '14~15번 비교 문항에서 "Back in the day, people used to..." vs "Nowadays..." 구조 고정하기',
      ],
      strategyTipKo:
        '12번에서 대안을 2가지 제시하고 14~15번에서 시제를 의도적으로 대조하면 채점관에게 AL 시그널을 강하게 줍니다.',
      criteria: step3Criteria,
      preset: {
        topicId: 'ALL',
        categoryGroup: 'ROLEPLAY',
        targetSeconds: 90,
        blindListening: false,
        stepLabel: 'Step 3 · 롤플레이·비교 90초',
      },
    },
    {
      stepId: 4,
      titleKo: 'Step 4 · 무텍스트 청취 & 실전 완주',
      subtitleKo: '질문 지문 숨기고 음성 2회 청취만으로 90초 실전 디펜스',
      targetLevelLabel: 'IH → AL 확정',
      actionItemsKo: [
        '실전 청취 모드(질문 가리기 + TTS 최대 2회 청취)를 켜고 전 유형 랜덤 디펜스하기',
        '주 2~3회는 쉬지 않고 5문항 이상 연속 녹음하며 후반부 발화 체력 점검하기',
        '난이도 5-5 서베이 전략 점검 및 약점 문항 오답 메모 최종 복기하기',
      ],
      strategyTipKo:
        '실제 시험장 화면에는 영어 질문 텍스트가 없습니다. 귀로만 듣고 3초 안에 첫 문장을 여는 훈련으로 AL을 확정하세요.',
      criteria: step4Criteria,
      preset: {
        topicId: 'ALL',
        categoryGroup: 'ALL',
        targetSeconds: 90,
        blindListening: true,
        stepLabel: 'Step 4 · 실전 블라인드 청취',
      },
    },
  ];

  // 집중 추천 Step 결정: 일정상 Step을 우선하되, 이전 Step이 이미 모두 완료되었으면 미완료 첫 Step 또는 현재 Step 추천
  const steps: RoadmapStepProgress[] = rawStepConfigs.map((cfg, idx) => {
    const offsetInfo = stepOffsets[idx];
    const stepStart = addDaysYmd(plan.startDate, offsetInfo.startOffset);
    const stepEnd =
      idx === stepOffsets.length - 1
        ? effectiveEndYmd
        : addDaysYmd(
            plan.startDate,
            offsetInfo.startOffset + offsetInfo.duration - 1,
          );
    const startWeek = Math.floor(offsetInfo.startOffset / 7) + 1;
    const endWeek = Math.max(
      startWeek,
      Math.ceil((offsetInfo.startOffset + offsetInfo.duration) / 7),
    );
    const weekRangeLabel =
      startWeek === endWeek ? `W${startWeek}` : `W${startWeek}~W${endWeek}`;

    const completionPercent = computeCriteriaCompletionPercent(cfg.criteria);
    const isGatePassed = cfg.criteria.every((c) => c.passed);

    let status: 'completed' | 'active' | 'upcoming' = 'upcoming';
    if (isGatePassed) {
      status = 'completed';
    } else if (cfg.stepId === scheduledStepId) {
      status = 'active';
    } else if (cfg.stepId < scheduledStepId) {
      status = 'active';
    }

    const recommendedQ = pickRecommendedQuestion(
      cfg.preset.categoryGroup ?? 'ALL',
      passedQuestionIds,
    );

    return {
      stepId: cfg.stepId,
      titleKo: cfg.titleKo,
      subtitleKo: cfg.subtitleKo,
      targetLevelLabel: cfg.targetLevelLabel,
      startDate: stepStart,
      endDate: stepEnd,
      durationDays: offsetInfo.duration,
      weekRangeLabel,
      status,
      actionItemsKo: cfg.actionItemsKo,
      strategyTipKo: cfg.strategyTipKo,
      criteria: cfg.criteria,
      completionPercent,
      isGatePassed,
      preset: {
        ...cfg.preset,
        questionId: recommendedQ.id,
      },
    };
  });

  // 오늘 집중할 Step: 아직 Exit Gate를 통과하지 못한 가장 앞선 Step(단, 일정상 Step을 넘기진 않거나 앞서가면 다음 미통과 Step으로 진급)
  const firstUnpassedStep = steps.find((s) => !s.isGatePassed);
  const focusStep =
    steps.find(
      (s) => s.stepId === scheduledStepId && !s.isGatePassed,
    ) ??
    firstUnpassedStep ??
    steps[3];
  const focusStepId = focusStep.stepId;

  // 4. 종합 성취율 및 예상 등급 게이지 산출
  const overallAchievementPercent = Math.round(
    steps.reduce((acc, s) => acc + s.completionPercent, 0) / steps.length,
  );

  let estimatedReadinessLevel: EstimatedOpicLevel = 'IM1';
  let nextLevelLabel = 'IM2 달성까지';
  let pointsToNextLevel = Math.max(0, 22 - overallAchievementPercent);

  if (overallAchievementPercent >= 88) {
    estimatedReadinessLevel = 'AL';
    nextLevelLabel = 'AL 목표 달성권 진입!';
    pointsToNextLevel = 0;
  } else if (overallAchievementPercent >= 68) {
    estimatedReadinessLevel = 'IH';
    nextLevelLabel = 'AL 달성권까지';
    pointsToNextLevel = 88 - overallAchievementPercent;
  } else if (overallAchievementPercent >= 45) {
    estimatedReadinessLevel = 'IM3';
    nextLevelLabel = 'IH 달성권까지';
    pointsToNextLevel = 68 - overallAchievementPercent;
  } else if (overallAchievementPercent >= 22) {
    estimatedReadinessLevel = 'IM2';
    nextLevelLabel = 'IM3 달성권까지';
    pointsToNextLevel = 45 - overallAchievementPercent;
  }

  const paceDiff = overallAchievementPercent - scheduleProgressPercent;
  let paceStatus: PaceStatus = 'on_track';
  let paceLabelKo = '일정 대비 순항 중';
  if (paceDiff >= 8) {
    paceStatus = 'ahead';
    paceLabelKo = `일정보다 +${paceDiff}% 앞서가는 중`;
  } else if (paceDiff <= -12) {
    paceStatus = 'behind';
    paceLabelKo = `일정 대비 ${Math.abs(paceDiff)}% 보충 필요`;
  }

  // 5. 오늘의 Step 맞춤 30분 3단 미션 생성
  const goalSessions = Math.max(1, plan.dailyGoalSessions);
  const warmupAction =
    focusStepId === 1
      ? ({ type: 'vocab' } as const)
      : ({ type: 'foundations', subTab: 'patterns' } as const);

  const warmupTitle =
    focusStepId === 1
      ? '만능 구동사 10개 & 주제 어휘 입으로 예열'
      : focusStepId === 2
        ? '과거 경험·감정 문장 패턴 5개 블라인드 인출'
        : focusStepId === 3
          ? '롤플레이·비교 핵심 패턴 5개 소리 내어 인출'
          : '취약 문장 패턴 5개 빠르게 점검 후 목 풀기';

  const nextQuestion = pickRecommendedQuestion(
    focusStep.preset.categoryGroup ?? 'ALL',
    passedQuestionIds,
  );

  const todayProgress =
    dailyProgress && dailyProgress.date === todayYmd
      ? dailyProgress
      : createEmptyDailyMissionProgress(todayYmd);

  const warmupCount = Math.max(
    todayProgress.warmupVocabItems.length,
    todayProgress.warmupPatternItems.length,
  );
  const autoWarmupCompleted =
    warmupCount >= DAILY_WARMUP_TARGET_ITEMS || practicedToday;
  const warmupCompleted =
    todayProgress.manualOverrides.mission_warmup ?? autoWarmupCompleted;

  const practiceCompleted =
    todayProgress.manualOverrides.mission_practice ?? isDailyGoalMet;

  const autoReviewCompleted =
    todayBucket.memoCount >= 1 || todayProgress.reviewCompleted;
  const reviewCompleted =
    todayProgress.manualOverrides.mission_review ?? autoReviewCompleted;

  const warmupBadge = warmupCompleted
    ? '예열 · 완료'
    : warmupCount > 0
      ? `예열 · ${Math.min(warmupCount, DAILY_WARMUP_TARGET_ITEMS)}/${DAILY_WARMUP_TARGET_ITEMS} 확인`
      : '예열 · 5분';

  const dailyMissions: DailyMissionItem[] = [
    {
      id: 'mission_warmup',
      badgeKo: warmupBadge,
      titleKo: warmupTitle,
      descriptionKo:
        focusStepId === 1
          ? '한글 뜻만 보고 영어 표현이 3초 안에 튀어나오는지 3개 이상 확인하세요.'
          : '"영어 가리기" 모드를 켜고 입으로 직접 문장 뼈대를 3개 이상 꺼내 보세요.',
      durationLabel: '5분',
      completed: warmupCompleted,
      ctaLabelKo: warmupCompleted
        ? '다시 예열하기'
        : focusStepId === 1
          ? '구동사 예열'
          : '패턴 예열',
      action: warmupAction,
    },
    {
      id: 'mission_practice',
      badgeKo: `본 훈련 · 오늘 ${Math.min(todayBucket.count, goalSessions)}/${goalSessions}회`,
      titleKo: `${focusStep.preset.stepLabel ?? focusStep.titleKo} 실전 녹음 (${goalSessions}세션)`,
      descriptionKo: `추천 문항: "${nextQuestion.promptKoHint}" — 스크립트 없이 끝까지 완주하세요.`,
      durationLabel: '20분',
      completed: practiceCompleted,
      ctaLabelKo: practiceCompleted ? '추가 연습하기' : '바로 훈련 시작',
      action: {
        type: 'practice',
        preset: {
          ...focusStep.preset,
          questionId: nextQuestion.id,
        },
      },
    },
    {
      id: 'mission_review',
      badgeKo: reviewCompleted ? '교정 · 완료' : '교정 · 5분',
      titleKo: '내 녹음 다시 듣기 & 시제 실수 1줄 오답 메모',
      descriptionKo:
        '녹음 직후 STT 자막과 AI 첨삭 프롬프트로 시제 이탈(Tense Drift) 문장을 찾아 3번 반복 발화하세요.',
      durationLabel: '5분',
      completed: reviewCompleted,
      ctaLabelKo: todayBucket.count > 0 ? '기록 복기하기' : '녹음 후 메모',
      action:
        todayBucket.count > 0
          ? { type: 'history' }
          : {
              type: 'practice',
              preset: {
                ...focusStep.preset,
                questionId: nextQuestion.id,
              },
            },
    },
  ];

  return {
    todayYmd,
    totalDays,
    elapsedDays,
    dDay,
    dDayLabel,
    currentWeek,
    totalWeeks,
    scheduleProgressPercent,
    overallAchievementPercent,
    paceStatus,
    paceLabelKo,
    estimatedReadinessLevel,
    nextLevelLabel,
    pointsToNextLevel,
    scheduledStepId,
    focusStepId,
    steps,
    dailyMissions,
    currentStreakDays,
    longestStreakDays,
    practicedToday,
    todaySessionCount: todayBucket.count,
    todayPassedCount: todayBucket.passedCount,
    todayDurationSec: todayBucket.durationSec,
    isDailyGoalMet,
    totalSessions: sessions.length,
    totalPassedSessions,
    totalDurationSec,
    uniqueQuestionsPassed: passedQuestionIds.size,
    activityHeatmap28,
  };
}
