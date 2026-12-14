import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  LockOpen,
  Mic,
  Settings2,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { getSessionsLatest } from '../db/sessionRepository';
import {
  MEMORIZED_PATTERNS_STORAGE_KEY,
  MEMORIZED_WORDS_STORAGE_KEY,
  loadStoredStringCount,
  useExamPlan,
} from '../hooks/useExamPlan';
import type {
  DailyMissionAction,
  EstimatedOpicLevel,
  PracticeSession,
  RoadmapStepId,
} from '../types/opic';
import {
  addDaysYmd,
  addMonthsYmd,
  computeRoadmapSummary,
  diffDaysYmd,
  formatDateYmd,
  formatShortDateKo,
} from '../utils/roadmapEngine';
import {
  loadDailyMissionProgress,
  setDailyMissionManualOverride,
  type DailyMissionProgress,
} from '../utils/dailyMissionProgress';
import { STORAGE_HYDRATED_EVENT } from '../utils/persistenceGuard';

export interface RoadmapViewProps {
  onNavigateAction: (action: DailyMissionAction) => void;
}

const LEVEL_STEPS: readonly EstimatedOpicLevel[] = [
  'IM1',
  'IM2',
  'IM3',
  'IH',
  'AL',
];

function formatTotalMinutes(totalSec: number): string {
  const mins = Math.floor(Math.max(0, totalSec) / 60);
  if (mins < 60) return `${mins}분`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}시간 ${rem}분` : `${hours}시간`;
}

export function RoadmapView({ onNavigateAction }: RoadmapViewProps) {
  const { plan, updatePlan, resetPlanToDefault } = useExamPlan();
  const [sessions, setSessions] = useState<PracticeSession[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [memorizedWords, setMemorizedWords] = useState<number>(() =>
    loadStoredStringCount(MEMORIZED_WORDS_STORAGE_KEY),
  );
  const [memorizedPatterns, setMemorizedPatterns] = useState<number>(() =>
    loadStoredStringCount(MEMORIZED_PATTERNS_STORAGE_KEY),
  );
  const [dailyProgress, setDailyProgress] = useState<DailyMissionProgress>(() =>
    loadDailyMissionProgress(),
  );

  // 시험 일정 설정 패널 열림 상태 및 폼 상태
  const [isEditingPlan, setIsEditingPlan] = useState<boolean>(false);
  const [draftStartDate, setDraftStartDate] = useState<string>(plan.startDate);
  const [draftExamDate, setDraftExamDate] = useState<string>(
    plan.targetExamDate,
  );
  const [draftDailyGoal, setDraftDailyGoal] = useState<number>(
    plan.dailyGoalSessions,
  );
  const startDateInputRef = useRef<HTMLInputElement | null>(null);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      const rows = await getSessionsLatest();
      setSessions(rows);
      setMemorizedWords(loadStoredStringCount(MEMORIZED_WORDS_STORAGE_KEY));
      setMemorizedPatterns(
        loadStoredStringCount(MEMORIZED_PATTERNS_STORAGE_KEY),
      );
      setDailyProgress(loadDailyMissionProgress());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshData();
      }
    };
    const handleHydrated = () => {
      void refreshData();
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [refreshData]);

  const summary = useMemo(
    () =>
      computeRoadmapSummary({
        plan,
        sessions,
        memorizedWordCount: memorizedWords,
        memorizedPatternCount: memorizedPatterns,
        dailyProgress,
      }),
    [plan, sessions, memorizedWords, memorizedPatterns, dailyProgress],
  );

  const handleToggleMissionComplete = useCallback(
    (missionId: string, currentlyCompleted: boolean) => {
      const updated = setDailyMissionManualOverride(
        missionId,
        !currentlyCompleted,
      );
      setDailyProgress(updated);
    },
    [],
  );

  const [expandedStepId, setExpandedStepId] = useState<RoadmapStepId | null>(
    summary.focusStepId,
  );

  useEffect(() => {
    setExpandedStepId(summary.focusStepId);
  }, [summary.focusStepId]);

  const handleOpenPlanEditor = (focusStartDate = false) => {
    setDraftStartDate(plan.startDate);
    setDraftExamDate(plan.targetExamDate);
    setDraftDailyGoal(plan.dailyGoalSessions);
    setIsEditingPlan(true);
    if (focusStartDate) {
      window.setTimeout(() => {
        startDateInputRef.current?.focus();
      }, 0);
    }
  };

  const handleChangeDraftStartDate = (nextStartDate: string) => {
    setDraftStartDate(nextStartDate);
    if (nextStartDate && diffDaysYmd(nextStartDate, draftExamDate) < 4) {
      setDraftExamDate(addMonthsYmd(nextStartDate, 4));
    }
  };

  const handleApplyStartDatePreset = (offsetDays: number) => {
    const today = formatDateYmd(new Date());
    const nextStart = addDaysYmd(today, offsetDays);
    handleChangeDraftStartDate(nextStart);
  };

  const handleApplyNextMondayStart = () => {
    const now = new Date();
    const day = now.getDay(); // 0=Sun, 1=Mon, ...
    const daysUntilMonday = day === 0 ? 1 : 8 - day;
    handleApplyStartDatePreset(daysUntilMonday);
  };

  const handleApplyMonthPreset = (months: number) => {
    const baseStart = draftStartDate || formatDateYmd(new Date());
    setDraftStartDate(baseStart);
    setDraftExamDate(addMonthsYmd(baseStart, months));
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    updatePlan({
      startDate: draftStartDate,
      targetExamDate: draftExamDate,
      dailyGoalSessions: draftDailyGoal,
    });
    setIsEditingPlan(false);
  };

  const draftTotalDays = Math.max(4, diffDaysYmd(draftStartDate, draftExamDate));
  const draftTotalWeeks = Math.max(1, Math.ceil(draftTotalDays / 7));
  const daysUntilStart = diffDaysYmd(summary.todayYmd, plan.startDate);

  const currentLevelIdx = LEVEL_STEPS.indexOf(summary.estimatedReadinessLevel);
  const completedMissionsCount = summary.dailyMissions.filter(
    (m) => m.completed,
  ).length;
  const nextIncompleteMissionId =
    summary.dailyMissions.find((m) => !m.completed)?.id ?? null;
  const focusStep =
    summary.steps.find((s) => s.stepId === summary.focusStepId) ??
    summary.steps[0];

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      {/* 1. 상단 히어로: D-Day & IM1 -> AL 성장 로드맵 헤더 */}
      <section
        aria-label="OPIc AL 목표 현황"
        className="relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 p-5 text-white shadow-sm dark:border-indigo-900/60 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold tracking-wide text-white backdrop-blur-xs">
                <Calendar className="h-3.5 w-3.5" />
                {summary.dDayLabel}
              </span>
              <span className="inline-flex items-center rounded-full bg-indigo-500/40 px-2.5 py-0.5 text-xs font-semibold text-indigo-100 ring-1 ring-white/20">
                {summary.currentWeek}주차 / 총 {summary.totalWeeks}주
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  summary.paceStatus === 'ahead'
                    ? 'bg-emerald-400/25 text-emerald-100 ring-1 ring-emerald-300/40'
                    : summary.paceStatus === 'behind'
                      ? 'bg-amber-400/25 text-amber-100 ring-1 ring-amber-300/40'
                      : 'bg-white/15 text-indigo-100'
                }`}
              >
                <TrendingUp className="h-3 w-3" />
                {summary.paceLabelKo}
              </span>
            </div>

            <h2 className="mt-3 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              IM1 → OPIc AL 완주 플랜
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-indigo-100/90 sm:text-sm">
              <button
                type="button"
                onClick={() => handleOpenPlanEditor(true)}
                title="클릭하여 학습 시작일 변경"
                className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-semibold text-white underline decoration-white/40 underline-offset-2 transition hover:bg-white/20"
              >
                {formatShortDateKo(plan.startDate)} 시작
              </button>
              {daysUntilStart > 0 && (
                <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-300/40">
                  시작까지 D-{daysUntilStart}
                </span>
              )}
              <span>·</span>
              <strong className="font-semibold text-white">
                {formatShortDateKo(plan.targetExamDate)} 시험 목표
              </strong>
              <span>({summary.totalDays}일 여정)</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleOpenPlanEditor(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20 active:scale-[0.98]"
          >
            <Settings2 className="h-3.5 w-3.5" />
            일정·목표 설정
          </button>
        </div>

        {/* IM1 -> IM2 -> IM3 -> IH -> AL 성장 게이지 */}
        <div className="mt-5 rounded-xl bg-slate-950/35 p-4 ring-1 ring-white/10 backdrop-blur-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-indigo-100">
              현재 실전 준비 등급
            </span>
            <span className="font-bold text-emerald-300">
              {summary.pointsToNextLevel > 0
                ? `${summary.nextLevelLabel} ${summary.pointsToNextLevel}%`
                : summary.nextLevelLabel}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {LEVEL_STEPS.map((lvl, idx) => {
              const reached = idx <= currentLevelIdx;
              const isCurrent = idx === currentLevelIdx;
              return (
                <div key={lvl} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-extrabold transition ${
                      isCurrent
                        ? 'bg-emerald-400 text-slate-950 shadow-xs ring-2 ring-white'
                        : reached
                          ? 'bg-indigo-400/40 text-white'
                          : 'bg-white/10 text-indigo-200/60'
                    }`}
                  >
                    {lvl}
                  </div>
                  <span className="text-[10px] font-medium text-indigo-200/80">
                    {idx === 0
                      ? '출발'
                      : idx === LEVEL_STEPS.length - 1
                        ? '최종목표'
                        : `Step ${idx}`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 종합 성취율 vs 시간 경과율 비교 바 */}
          <div className="mt-4 space-y-2">
            <div>
              <div className="flex justify-between text-[11px] font-medium text-indigo-100">
                <span>내 AL 종합 성취도</span>
                <span className="font-bold text-emerald-300">
                  {summary.overallAchievementPercent}%
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${summary.overallAchievementPercent}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-medium text-indigo-200/80">
                <span>시험일까지 일정 경과율</span>
                <span>{summary.scheduleProgressPercent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-indigo-300/75 transition-all duration-300"
                  style={{ width: `${summary.scheduleProgressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 시험일 및 목표 수정 패널 */}
      {isEditingPlan && (
        <section
          aria-label="시험 일정 설정"
          className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-800/70 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              시험일 및 일일 목표 설정
            </h3>
            <button
              type="button"
              onClick={() => setIsEditingPlan(false)}
              aria-label="설정 닫기"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSavePlan} className="mt-4 space-y-4">
            {/* 학습 시작일 & 목표 시험일 직접 선택 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    학습 시작일
                  </span>
                  <input
                    ref={startDateInputRef}
                    type="date"
                    value={draftStartDate}
                    onChange={(e) => handleChangeDraftStartDate(e.target.value)}
                    required
                    className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:[color-scheme:dark]"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyStartDatePreset(0)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    오늘
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStartDatePreset(1)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    내일
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyNextMondayStart}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    다음 주 월요일
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    목표 OPIc 시험일
                  </span>
                  <input
                    type="date"
                    value={draftExamDate}
                    min={addDaysYmd(draftStartDate, 4)}
                    onChange={(e) => setDraftExamDate(e.target.value)}
                    required
                    className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:[color-scheme:dark]"
                  />
                </label>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  총 <strong className="text-indigo-600 dark:text-indigo-400">{draftTotalDays}일</strong> ({draftTotalWeeks}주) 일정으로 4단계 자동 배분
                </p>
              </div>
            </div>

            {/* 선택한 시작일 기준 빠른 기간 프리셋 */}
            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                선택한 시작일({formatShortDateKo(draftStartDate)}) 기준 목표 기간 빠르게 맞추기
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { label: '2개월 단기', months: 2 },
                  { label: '4개월 표준 (추천)', months: 4 },
                  { label: '6개월 여유', months: 6 },
                ].map((preset) => (
                  <button
                    key={preset.months}
                    type="button"
                    onClick={() => handleApplyMonthPreset(preset.months)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-indigo-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                일일 목표 녹음 횟수 (하루 3회 ≈ 25~30분 루틴)
              </span>
              <div className="mt-2 flex gap-2">
                {[2, 3, 4, 5].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setDraftDailyGoal(cnt)}
                    className={`flex-1 rounded-xl border py-2 text-xs font-bold transition ${
                      draftDailyGoal === cnt
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    하루 {cnt}회
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  resetPlanToDefault();
                  setIsEditingPlan(false);
                }}
                className="text-xs font-medium text-slate-500 underline hover:text-slate-700 dark:text-slate-400"
              >
                오늘부터 4개월 기본값으로 초기화
              </button>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500"
              >
                <Check className="h-3.5 w-3.5" />
                스케줄 저장
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 2. 오늘 내가 해야 할 일 (Step 맞춤 30분 액션 체크리스트) */}
      <section
        aria-label="오늘의 해야 할 일"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                오늘 내가 해야 할 일 (30분 루틴)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              현재 집중 시기:{' '}
              <strong className="font-semibold text-indigo-600 dark:text-indigo-400">
                {focusStep.titleKo}
              </strong>
            </p>
          </div>

          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              completedMissionsCount === summary.dailyMissions.length
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
            }`}
          >
            {completedMissionsCount}/{summary.dailyMissions.length} 완료
          </span>
        </div>

        {summary.isDailyGoalMet && (
          <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Award className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              오늘의 목표 녹음({plan.dailyGoalSessions}회)을 달성했습니다! AL에
              한 걸음 더 가까워졌어요.
            </span>
          </div>
        )}

        <div className="mt-3.5 space-y-2.5">
          {summary.dailyMissions.map((mission) => (
            <div
              key={mission.id}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition sm:flex-row sm:items-center ${
                mission.completed
                  ? 'border-emerald-200/90 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleToggleMissionComplete(mission.id, mission.completed)
                  }
                  aria-pressed={mission.completed}
                  aria-label={
                    mission.completed
                      ? `${mission.titleKo} 완료 해제`
                      : `${mission.titleKo} 완료로 체크`
                  }
                  title={
                    mission.completed
                      ? '클릭하여 완료 해제'
                      : '클릭하여 수동 완료 체크'
                  }
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition active:scale-95 ${
                    mission.completed
                      ? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600'
                      : 'border-slate-300 bg-white text-transparent hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        mission.completed
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
                      }`}
                    >
                      {mission.badgeKo}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-sm font-bold leading-snug ${
                      mission.completed
                        ? 'text-slate-500 line-through decoration-emerald-500/60 dark:text-slate-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {mission.titleKo}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {mission.descriptionKo}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateAction(mission.action)}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                  mission.id === nextIncompleteMissionId
                    ? 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-500'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span>{mission.ctaLabelKo}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. 동기부여 스트릭 & 28일 발화 잔디 */}
      <section
        aria-label="연속 학습 및 누적 성취 기록"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Flame
                className={`h-4 w-4 ${
                  summary.practicedToday
                    ? 'text-amber-500'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>연속 스트릭</span>
            </div>
            <p className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
              {summary.currentStreakDays}일
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {summary.practicedToday
                ? '오늘 출석 완료!'
                : '오늘 1회 녹음 필요'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Target className="h-4 w-4 text-indigo-500" />
              <span>정복한 문항</span>
            </div>
            <p className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
              {summary.uniqueQuestionsPassed}
              <span className="text-xs font-semibold text-slate-400">/48</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              총 통과 {summary.totalPassedSessions}회
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Clock className="h-4 w-4 text-emerald-500" />
              <span>누적 발화</span>
            </div>
            <p className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
              {formatTotalMinutes(summary.totalDurationSec)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              총 녹음 {summary.totalSessions}회
            </p>
          </div>
        </div>

        {/* 최근 28일 잔디 히트맵 */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              최근 28일 발화 스탬프
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              최장 연속 {summary.longestStreakDays}일
            </span>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {summary.activityHeatmap28.map((cell) => {
              const intensityClass =
                cell.count >= plan.dailyGoalSessions
                  ? 'bg-emerald-500 text-white dark:bg-emerald-500'
                  : cell.count >= 1
                    ? 'bg-emerald-200 text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-200'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800/80 dark:text-slate-500';

              const dayNum = cell.date.slice(8, 10).replace(/^0/, '');
              return (
                <div
                  key={cell.date}
                  title={`${cell.date}: ${cell.count}회 녹음`}
                  className={`flex h-8 flex-col items-center justify-center rounded-lg text-[11px] font-bold transition ${intensityClass} ${
                    cell.isToday
                      ? 'ring-2 ring-indigo-600 dark:ring-indigo-400'
                      : ''
                  }`}
                >
                  <span>{dayNum}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. 시기별 4-Step 역산 로드맵 & Exit Gate */}
      <section
        aria-label="시기별 4단계 로드맵"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              시기별 Step 로드맵 & 중간 목표 (Exit Gate)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              시험일에서 역산한 4단계 경로입니다. 각 Step의 Exit Gate를 순서대로
              돌파하세요.
            </p>
          </div>
          {isLoading && (
            <span className="text-[11px] text-slate-400">집계 중...</span>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {summary.steps.map((step) => {
            const isExpanded = expandedStepId === step.stepId;
            const isFocus = step.stepId === summary.focusStepId;

            return (
              <div
                key={step.stepId}
                className={`overflow-hidden rounded-2xl border transition ${
                  step.isGatePassed
                    ? 'border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/60 dark:bg-emerald-950/15'
                    : isFocus
                      ? 'border-indigo-300 bg-indigo-50/30 ring-1 ring-indigo-200 dark:border-indigo-700 dark:bg-indigo-950/20 dark:ring-indigo-800/60'
                      : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedStepId((prev) =>
                      prev === step.stepId ? null : step.stepId,
                    )
                  }
                  aria-expanded={isExpanded}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          step.isGatePassed
                            ? 'bg-emerald-500 text-white'
                            : isFocus
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {step.isGatePassed
                          ? '통과 완료'
                          : isFocus
                            ? '현재 집중 시기'
                            : step.weekRangeLabel}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-indigo-300 dark:ring-slate-700">
                        {step.targetLevelLabel}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {formatShortDateKo(step.startDate)} ~{' '}
                        {formatShortDateKo(step.endDate)} ({step.durationDays}일)
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-white sm:text-base">
                      {step.titleKo}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {step.subtitleKo}
                    </p>

                    {/* Step 달성률 프로그레스 바 */}
                    <div className="mt-3 flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            step.isGatePassed
                              ? 'bg-emerald-500'
                              : 'bg-indigo-600 dark:bg-indigo-500'
                          }`}
                          style={{ width: `${step.completionPercent}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs font-extrabold text-slate-700 dark:text-slate-200">
                        {step.completionPercent}%
                      </span>
                    </div>
                  </div>

                  <span className="mt-1 shrink-0 text-slate-400">
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="space-y-4 border-t border-slate-200/70 bg-white/90 p-4 dark:border-slate-800/80 dark:bg-slate-900/70">
                    {/* Exit Gate 정량 기준 */}
                    <div>
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <LockOpen className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        중간 목표 (Exit Gate 달성 현황)
                      </h4>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {step.criteria.map((c) => {
                          const pct = Math.min(
                            100,
                            Math.round((c.current / c.target) * 100),
                          );
                          return (
                            <div
                              key={c.id}
                              className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                                  {c.passed ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                  ) : (
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                                  )}
                                  {c.labelKo}
                                </span>
                                <span
                                  className={`font-mono text-xs font-bold ${
                                    c.passed
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {Math.min(c.current, c.target)}/{c.target}
                                  {c.unit}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full ${
                                    c.passed
                                      ? 'bg-emerald-500'
                                      : 'bg-indigo-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 이 시기에 해야 할 일 */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        이 Step에서 해야 할 핵심 행동
                      </h4>
                      <ul className="mt-2 space-y-1.5">
                        {step.actionItemsKo.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* 코치 팁 + 즉시 훈련 시작 버튼 */}
                    <div className="flex flex-col justify-between gap-3 rounded-xl bg-indigo-50/80 p-3 dark:bg-indigo-950/40 sm:flex-row sm:items-center">
                      <p className="text-xs leading-relaxed text-indigo-900 dark:text-indigo-200">
                        <strong className="font-bold">AL 전략:</strong>{' '}
                        {step.strategyTipKo}
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigateAction({
                            type: 'practice',
                            preset: step.preset,
                          })
                        }
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500 active:scale-[0.98]"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        이 Step 훈련 시작
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
