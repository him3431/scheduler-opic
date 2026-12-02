import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Save,
  Shuffle,
  Sparkles,
  Square,
  Timer,
  Volume2,
} from 'lucide-react';
import {
  SEED_PHRASAL_VERBS,
  SEED_QUESTIONS,
  SEED_SKELETON_TEMPLATES,
  SEED_TOPICS,
} from '../data';
import { saveSession } from '../db/sessionRepository';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { usePhrasalVerbMatcher } from '../hooks/usePhrasalVerbMatcher';
import {
  STAGE1_PASS_SECONDS,
  usePracticeTimer,
  type PracticeTargetSeconds,
} from '../hooks/usePracticeTimer';
import type {
  PhrasalVerb,
  PracticePreset,
  Question,
  QuestionCategoryGroup,
  QuestionType,
  RequiredTense,
  SkeletonSlotKey,
} from '../types/opic';
import { buildAiEvaluationPrompt } from '../utils/aiPromptBuilder';
import { markDailyReviewCompleted } from '../utils/dailyMissionProgress';
import { matchesCategoryGroup } from '../utils/roadmapEngine';

export interface PracticeStageProps {
  preset?: PracticePreset | null;
}

const QUESTION_TYPE_META: Record<
  QuestionType,
  { labelKo: string; badgeClass: string }
> = {
  DESCRIPTION: {
    labelKo: '묘사',
    badgeClass:
      'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  },
  ROUTINE: {
    labelKo: '루틴',
    badgeClass:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  PAST_EXPERIENCE: {
    labelKo: '과거 경험',
    badgeClass:
      'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
  ROLEPLAY_ASK: {
    labelKo: '롤플레이 · 11번 질문',
    badgeClass:
      'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
  },
  ROLEPLAY_PROBLEM: {
    labelKo: '롤플레이 · 12번 대안',
    badgeClass:
      'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  },
  COMPARISON_ISSUE: {
    labelKo: '비교 · 이슈 (14~15번)',
    badgeClass:
      'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  },
};

const CATEGORY_GROUP_TABS: {
  id: QuestionCategoryGroup;
  labelKo: string;
}[] = [
  { id: 'ALL', labelKo: '전체 유형' },
  { id: 'BASIC', labelKo: 'Step1 묘사·루틴' },
  { id: 'PAST', labelKo: 'Step2 과거경험' },
  { id: 'ROLEPLAY', labelKo: 'Step3 롤플레이' },
  { id: 'COMPARISON', labelKo: 'Step3 비교·이슈' },
];

const TENSE_LABELS: Record<RequiredTense, string> = {
  PRESENT: '현재 시제 중심',
  PAST: '과거 시제 유지',
  MIXED: '시제 전환 주의',
};

const SKELETON_SLOTS: { key: SkeletonSlotKey; badge: string; titleKo: string }[] =
  [
    { key: 'intro', badge: 'STEP 1', titleKo: '도입' },
    { key: 'body', badge: 'STEP 2', titleKo: '본론' },
    { key: 'conclusion', badge: 'STEP 3', titleKo: '결론' },
  ];

const PHRASAL_VERB_MAP = new Map<string, PhrasalVerb>(
  SEED_PHRASAL_VERBS.map((pv) => [pv.id, pv]),
);

const TOPIC_MAP = new Map(SEED_TOPICS.map((topic) => [topic.id, topic]));
const QUESTION_MAP = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));

const MAX_EXAM_LISTENS = 2;

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickMissionPhrasalVerbs(
  question: Question,
  preferRecommended = true,
): PhrasalVerb[] {
  const selected: PhrasalVerb[] = [];
  const usedIds = new Set<string>();

  if (preferRecommended) {
    for (const id of question.recommendedPhrasalVerbIds) {
      const pv = PHRASAL_VERB_MAP.get(id);
      if (pv && !usedIds.has(pv.id)) {
        selected.push(pv);
        usedIds.add(pv.id);
      }
      if (selected.length === 2) return selected;
    }
  }

  const remaining = shuffleArray(
    SEED_PHRASAL_VERBS.filter((pv) => !usedIds.has(pv.id)),
  );
  for (const pv of remaining) {
    selected.push(pv);
    if (selected.length === 2) break;
  }

  return selected;
}

function pickRandomQuestion(
  pool: readonly Question[],
  excludeQuestionId?: string,
): Question {
  if (pool.length === 0) {
    return SEED_QUESTIONS[0];
  }
  const candidates =
    pool.length > 1 && excludeQuestionId
      ? pool.filter((q) => q.id !== excludeQuestionId)
      : pool;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] ?? pool[0];
}

function toTargetSeconds(sec: number): PracticeTargetSeconds {
  if (sec >= 90) return 90;
  if (sec >= 75) return 75;
  return 60;
}

export function PracticeStage({ preset = null }: PracticeStageProps) {
  const [selectedTopicId, setSelectedTopicId] = useState<string>('ALL');
  const [selectedCategoryGroup, setSelectedCategoryGroup] =
    useState<QuestionCategoryGroup>('ALL');
  const [currentQuestion, setCurrentQuestion] = useState<Question>(
    () => SEED_QUESTIONS[0],
  );
  const [missionVerbs, setMissionVerbs] = useState<PhrasalVerb[]>(() =>
    pickMissionPhrasalVerbs(SEED_QUESTIONS[0], true),
  );
  const [showPatternHints, setShowPatternHints] = useState<boolean>(false);

  // 실전 청취 모드 (질문 가리기 + TTS 최대 2회 재생)
  const [blindListening, setBlindListening] = useState<boolean>(false);
  const [listenCount, setListenCount] = useState<number>(0);
  const [isSpeakingPrompt, setIsSpeakingPrompt] = useState<boolean>(false);
  const [activeStepBanner, setActiveStepBanner] = useState<string | null>(null);

  // STT로 자동 감지된 항목을 사용자가 수동으로 해제한 경우를 추적
  const [dismissedDetectedIds, setDismissedDetectedIds] = useState<string[]>(
    [],
  );

  // 녹음 후 자가 점검 및 복사 상태
  const [checkDuration, setCheckDuration] = useState<boolean>(false);
  const [checkPhrasalVerb, setCheckPhrasalVerb] = useState<boolean>(false);
  const [memo, setMemo] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSessionId, setSavedSessionId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [promptCopied, setPromptCopied] = useState<boolean>(false);

  const recorder = useAudioRecorder();
  const timer = usePracticeTimer(60);
  const matcher = usePhrasalVerbMatcher({
    targetPhrasalVerbs: missionVerbs,
  });

  const isTtsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingPrompt(false);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const filteredQuestions = useMemo(() => {
    return SEED_QUESTIONS.filter((q) => {
      const topicOk =
        selectedTopicId === 'ALL' || q.topicId === selectedTopicId;
      const catOk = matchesCategoryGroup(q.type, selectedCategoryGroup);
      return topicOk && catOk;
    });
  }, [selectedTopicId, selectedCategoryGroup]);

  const currentTopic = TOPIC_MAP.get(currentQuestion.topicId);
  const questionTypeMeta = QUESTION_TYPE_META[currentQuestion.type];

  const skeletonTemplate = useMemo(() => {
    return (
      SEED_SKELETON_TEMPLATES.find(
        (tpl) => tpl.questionType === currentQuestion.type,
      ) ?? SEED_SKELETON_TEMPLATES[0]
    );
  }, [currentQuestion.type]);

  const effectiveCheckedPvIds = useMemo(() => {
    const result = new Set<string>();
    for (const pv of missionVerbs) {
      const isDetected =
        matcher.detectedIds.includes(pv.id) &&
        !dismissedDetectedIds.includes(pv.id);
      const isManual = matcher.manualCheckedIds.includes(pv.id);
      if (isDetected || isManual) {
        result.add(pv.id);
      }
    }
    return Array.from(result);
  }, [
    missionVerbs,
    matcher.detectedIds,
    matcher.manualCheckedIds,
    dismissedDetectedIds,
  ]);

  const isBusyRecording =
    recorder.status === 'recording' || recorder.status === 'requesting';

  const { resetRecording } = recorder;
  const { reset: resetTimer, setTargetSeconds } = timer;
  const { reset: resetMatcher } = matcher;

  const resetAttemptState = useCallback(() => {
    stopSpeech();
    resetRecording();
    resetTimer();
    resetMatcher();
    setListenCount(0);
    setDismissedDetectedIds([]);
    setCheckDuration(false);
    setCheckPhrasalVerb(false);
    setMemo('');
    setSavedSessionId(null);
    setSaveError(null);
    setPromptCopied(false);
  }, [stopSpeech, resetRecording, resetTimer, resetMatcher]);

  const applyQuestion = useCallback(
    (
      nextQuestion: Question,
      preferRecommended = true,
      overrideTargetSec?: PracticeTargetSeconds,
    ) => {
      resetAttemptState();
      setCurrentQuestion(nextQuestion);
      setMissionVerbs(pickMissionPhrasalVerbs(nextQuestion, preferRecommended));
      setTargetSeconds(
        overrideTargetSec ?? toTargetSeconds(nextQuestion.targetSeconds),
      );
      setShowPatternHints(false);
    },
    [resetAttemptState, setTargetSeconds],
  );

  // 로드맵 대시보드에서 넘어온 Step 프리셋 반영
  const appliedPresetIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!preset || appliedPresetIdRef.current === preset.id) return;
    appliedPresetIdRef.current = preset.id;

    const nextTopic = preset.topicId ?? 'ALL';
    const nextCat = preset.categoryGroup ?? 'ALL';
    setSelectedTopicId(nextTopic);
    setSelectedCategoryGroup(nextCat);
    setBlindListening(Boolean(preset.blindListening));
    setActiveStepBanner(preset.stepLabel ?? null);

    const pool = SEED_QUESTIONS.filter((q) => {
      const topicOk = nextTopic === 'ALL' || q.topicId === nextTopic;
      const catOk = matchesCategoryGroup(q.type, nextCat);
      return topicOk && catOk;
    });

    const targetQ =
      (preset.questionId ? QUESTION_MAP.get(preset.questionId) : undefined) ??
      pool[0] ??
      SEED_QUESTIONS[0];

    applyQuestion(targetQ, true, preset.targetSeconds);
  }, [preset, applyQuestion]);

  const handleSelectTopic = (topicId: string) => {
    if (isBusyRecording) return;
    setSelectedTopicId(topicId);

    const nextPool = SEED_QUESTIONS.filter((q) => {
      const topicOk = topicId === 'ALL' || q.topicId === topicId;
      const catOk = matchesCategoryGroup(q.type, selectedCategoryGroup);
      return topicOk && catOk;
    });

    if (!nextPool.some((q) => q.id === currentQuestion.id)) {
      const nextQuestion = nextPool[0] ?? SEED_QUESTIONS[0];
      applyQuestion(nextQuestion, true);
    }
  };

  const handleSelectCategoryGroup = (group: QuestionCategoryGroup) => {
    if (isBusyRecording) return;
    setSelectedCategoryGroup(group);

    const nextPool = SEED_QUESTIONS.filter((q) => {
      const topicOk =
        selectedTopicId === 'ALL' || q.topicId === selectedTopicId;
      const catOk = matchesCategoryGroup(q.type, group);
      return topicOk && catOk;
    });

    if (!nextPool.some((q) => q.id === currentQuestion.id)) {
      const nextQuestion = nextPool[0] ?? SEED_QUESTIONS[0];
      applyQuestion(nextQuestion, true);
    }
  };

  const handlePickRandomQuestion = () => {
    if (isBusyRecording) return;
    const nextQuestion = pickRandomQuestion(
      filteredQuestions,
      currentQuestion.id,
    );
    applyQuestion(nextQuestion, true);
  };

  const handleSpeakQuestion = () => {
    if (!isTtsSupported) return;
    if (blindListening && listenCount >= MAX_EXAM_LISTENS) return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentQuestion.promptEn);
      utterance.lang = 'en-US';
      utterance.rate = 0.92;
      utterance.onstart = () => setIsSpeakingPrompt(true);
      utterance.onend = () => setIsSpeakingPrompt(false);
      utterance.onerror = () => setIsSpeakingPrompt(false);
      window.speechSynthesis.speak(utterance);
      setListenCount((prev) => prev + 1);
    } catch {
      setIsSpeakingPrompt(false);
    }
  };

  const handleRerollMissionVerbs = () => {
    if (isBusyRecording) return;
    matcher.reset();
    setDismissedDetectedIds([]);
    setMissionVerbs(pickMissionPhrasalVerbs(currentQuestion, false));
  };

  const handleTogglePhrasalVerb = (pvId: string) => {
    const isCurrentlyChecked = effectiveCheckedPvIds.includes(pvId);
    const isDetectedByStt = matcher.detectedIds.includes(pvId);
    const isManualChecked = matcher.manualCheckedIds.includes(pvId);

    if (isCurrentlyChecked) {
      if (isManualChecked) {
        matcher.toggleManualCheck(pvId);
      }
      if (isDetectedByStt) {
        setDismissedDetectedIds((prev) =>
          prev.includes(pvId) ? prev : [...prev, pvId],
        );
      }
    } else {
      if (dismissedDetectedIds.includes(pvId)) {
        setDismissedDetectedIds((prev) => prev.filter((id) => id !== pvId));
      }
      if (!isDetectedByStt && !isManualChecked) {
        matcher.toggleManualCheck(pvId);
      }
    }
  };

  const handleStartRecording = async () => {
    if (isBusyRecording) return;

    stopSpeech();
    timer.reset();
    matcher.reset();
    setDismissedDetectedIds([]);
    setCheckDuration(false);
    setCheckPhrasalVerb(false);
    setMemo('');
    setSavedSessionId(null);
    setSaveError(null);
    setPromptCopied(false);

    const started = await recorder.startRecording();
    if (started) {
      timer.start();
      matcher.startListening();
    }
  };

  const handleStopRecording = () => {
    if (recorder.status !== 'recording') return;
    recorder.stopRecording();
    timer.stop();
    matcher.stopListening();
  };

  const latestSelfCheckRef = useRef({
    isStage1Passed: false,
    usedPvCount: 0,
  });
  latestSelfCheckRef.current = {
    isStage1Passed: timer.isStage1Passed,
    usedPvCount: effectiveCheckedPvIds.length,
  };

  useEffect(() => {
    if (recorder.status === 'stopped') {
      setCheckDuration(latestSelfCheckRef.current.isStage1Passed);
      setCheckPhrasalVerb(latestSelfCheckRef.current.usedPvCount >= 1);
    }
  }, [recorder.status]);

  const handleCopyAiPrompt = async () => {
    const text = buildAiEvaluationPrompt({
      question: currentQuestion,
      missionVerbs,
      transcript: matcher.transcript,
      durationSec: timer.elapsedSec,
      targetSeconds: timer.targetSeconds,
      maxSilenceSec: matcher.maxSilenceSec,
    });
    try {
      await navigator.clipboard.writeText(text);
      markDailyReviewCompleted();
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 3000);
    } catch {
      // 클립보드 권한 실패 시 무시
    }
  };

  const handleSaveSession = async () => {
    if (isSaving || savedSessionId !== null) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      const id = await saveSession({
        questionId: currentQuestion.id,
        topicId: currentQuestion.topicId,
        questionType: currentQuestion.type,
        durationSec: timer.elapsedSec,
        targetPhrasalVerbs: missionVerbs.map((pv) => pv.id),
        usedPhrasalVerbs: effectiveCheckedPvIds,
        audioBlob: recorder.audioBlob ?? undefined,
        mimeType: recorder.mimeType || 'audio/webm',
        selfCheckPassed: checkDuration && checkPhrasalVerb,
        memo: memo.trim(),
        transcript: matcher.transcript.trim() || undefined,
        maxSilenceSec: matcher.maxSilenceSec,
        blindListening,
      });
      setSavedSessionId(id);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : '세션을 IndexedDB에 저장하는 중 오류가 발생했습니다.';
      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const marker45Percent = (STAGE1_PASS_SECONDS / timer.targetSeconds) * 100;
  const selfCheckPassed = checkDuration && checkPhrasalVerb;
  const hideQuestionText = blindListening && recorder.status !== 'stopped';

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      {/* Step 미션 연결 배너 */}
      {activeStepBanner && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/90 px-4 py-2.5 text-xs font-semibold text-indigo-800 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-200">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            로드맵 맞춤 세팅 적용됨: <strong>{activeStepBanner}</strong>
          </span>
          <button
            type="button"
            onClick={() => setActiveStepBanner(null)}
            className="text-[11px] text-indigo-600 underline dark:text-indigo-400"
          >
            닫기
          </button>
        </div>
      )}

      {/* 1. 질문 선택 바 */}
      <section
        aria-label="서베이 질문 선택"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              문항 풀 필터
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {filteredQuestions.length}문항
            </span>
          </div>

          <button
            type="button"
            onClick={handlePickRandomQuestion}
            disabled={isBusyRecording}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5" />
            랜덤 질문 뽑기
          </button>
        </div>

        {/* Step별 문항 유형 그룹 필터 */}
        <div
          role="group"
          aria-label="Step별 문항 유형 필터"
          className="mt-3 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {CATEGORY_GROUP_TABS.map((tab) => {
            const active = selectedCategoryGroup === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectCategoryGroup(tab.id)}
                disabled={isBusyRecording}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.labelKo}
              </button>
            );
          })}
        </div>

        {/* 8개 서베이 주제 필터 칩 */}
        <div
          role="group"
          aria-label="8개 서베이 주제 필터"
          className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          <button
            type="button"
            onClick={() => handleSelectTopic('ALL')}
            disabled={isBusyRecording}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              selectedTopicId === 'ALL'
                ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900'
                : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            전체 주제
          </button>
          {SEED_TOPICS.map((topic) => {
            const active = selectedTopicId === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => handleSelectTopic(topic.id)}
                disabled={isBusyRecording}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {topic.nameKo}
              </button>
            );
          })}
        </div>

        {/* 선택된 주제가 있을 때 개별 문항 빠른 전환 */}
        {selectedTopicId !== 'ALL' && filteredQuestions.length > 1 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <span className="mr-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              세부 문항:
            </span>
            {filteredQuestions.map((q) => {
              const meta = QUESTION_TYPE_META[q.type];
              const isSelected = q.id === currentQuestion.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => applyQuestion(q, true)}
                  disabled={isBusyRecording}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    isSelected
                      ? 'bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/80 dark:text-indigo-300 dark:ring-indigo-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {meta.labelKo}
                </button>
              );
            })}
          </div>
        )}

        {/* 선택된 질문 카드 + 실전 청취(블라인드) 컨트롤 */}
        <div className="mt-4 rounded-xl border border-slate-200/90 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${questionTypeMeta.badgeClass}`}
              >
                {questionTypeMeta.labelKo}
              </span>
              {currentTopic && (
                <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {currentTopic.nameKo}
                </span>
              )}
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                {TENSE_LABELS[currentQuestion.requiredTense]}
              </span>
            </div>

            {/* 실전 청취 모드 토글 & TTS 재생 버튼 */}
            <div className="flex items-center gap-1.5">
              {isTtsSupported && (
                <button
                  type="button"
                  onClick={handleSpeakQuestion}
                  disabled={
                    isBusyRecording ||
                    (blindListening && listenCount >= MAX_EXAM_LISTENS)
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>
                    {isSpeakingPrompt
                      ? '재생 중...'
                      : blindListening
                        ? `질문 듣기 (${listenCount}/${MAX_EXAM_LISTENS})`
                        : '질문 듣기'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isBusyRecording) return;
                  setBlindListening((prev) => !prev);
                  setListenCount(0);
                }}
                disabled={isBusyRecording}
                aria-pressed={blindListening}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                  blindListening
                    ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                <span>실전 청취</span>
              </button>
            </div>
          </div>

          {hideQuestionText ? (
            <div className="mt-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 text-center dark:border-amber-800/70 dark:bg-amber-950/25">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                실전 시험 청취 모드 (질문 텍스트 숨김)
              </p>
              <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300/80">
                실제 OPIc 시험장처럼 <strong>질문 듣기</strong> 버튼을 눌러 귀로만
                질문을 파악한 뒤 녹음을 시작하세요. (녹음 종료 시 지문 공개)
              </p>
            </div>
          ) : (
            <>
              <p className="mt-3 text-lg font-bold leading-snug tracking-tight text-slate-900 dark:text-white sm:text-xl">
                {currentQuestion.promptEn}
              </p>
              <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                미션 가이드: {currentQuestion.promptKoHint}
              </p>
            </>
          )}
        </div>
      </section>

      {/* 2. 블라인드 3단 뼈대 가이드 (Active Recall) */}
      <section
        aria-label="블라인드 3단 뼈대 가이드"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {skeletonTemplate.titleKo}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              스크립트 없이 뼈대 순서대로 직접 문장을 떠올려 말해보세요.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowPatternHints((prev) => !prev)}
            aria-expanded={showPatternHints}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showPatternHints
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {showPatternHints ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                패턴 힌트 숨기기
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                패턴 힌트 보기
              </>
            )}
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {SKELETON_SLOTS.map((slot) => {
            const slotMeta = skeletonTemplate.slots[slot.key];
            const starterLine =
              currentQuestion.skeletonHints[slot.key] ||
              slotMeta.starterPatterns[0] ||
              '';

            return (
              <div
                key={slot.key}
                className={`rounded-xl border p-3.5 transition ${
                  showPatternHints
                    ? 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-900/60 dark:bg-indigo-950/25'
                    : 'border-dashed border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wide text-indigo-600 dark:text-indigo-400">
                    {slot.badge}
                  </span>
                  <span className="rounded-md bg-white px-2 py-0.5 text-xs font-bold text-slate-800 shadow-2xs dark:bg-slate-900 dark:text-slate-200">
                    [{slot.titleKo}]
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {slotMeta.roleKo}
                </p>

                {showPatternHints ? (
                  <p className="mt-2 text-xs font-semibold leading-relaxed text-indigo-950 dark:text-indigo-100">
                    “{starterLine}”
                  </p>
                ) : (
                  <p className="mt-2 select-none text-[11px] text-slate-400 dark:text-slate-500">
                    막힐 때만 힌트를 켜세요
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. 미션 구동사 2개 */}
      <section
        aria-label="미션 구동사"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              미션 구동사 (2개 중 1개 이상 사용)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                matcher.isListening
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {matcher.isListening ? (
                <>
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  STT 자동 감지 중
                </>
              ) : matcher.isSupported ? (
                '녹음 시 STT 자동 감지'
              ) : (
                '클릭 수동 체크'
              )}
            </span>

            <button
              type="button"
              onClick={handleRerollMissionVerbs}
              disabled={isBusyRecording}
              title="만능 구동사 10개 중 랜덤 2개 다시 뽑기"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3" />
              재배정
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {missionVerbs.map((pv) => {
            const isChecked = effectiveCheckedPvIds.includes(pv.id);
            const isAutoDetected =
              matcher.detectedIds.includes(pv.id) &&
              !dismissedDetectedIds.includes(pv.id);

            return (
              <button
                key={pv.id}
                type="button"
                onClick={() => handleTogglePhrasalVerb(pv.id)}
                aria-pressed={isChecked}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition active:scale-[0.99] ${
                  isChecked
                    ? 'border-emerald-300 bg-emerald-50/80 dark:border-emerald-700/80 dark:bg-emerald-950/35'
                    : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-indigo-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-base font-bold ${
                        isChecked
                          ? 'text-emerald-800 dark:text-emerald-200'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {pv.expression}
                    </span>
                    {isAutoDetected && (
                      <span className="rounded-full bg-emerald-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/80 dark:text-emerald-200">
                        STT
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                    {pv.meaningKo}
                  </p>
                </div>

                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
                    isChecked
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-slate-300 bg-white text-transparent dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  <Check className="h-4 w-4" />
                </span>
              </button>
            );
          })}
        </div>

        {matcher.error && (
          <p className="mt-2.5 text-xs text-amber-600 dark:text-amber-400">
            {matcher.error}
          </p>
        )}
      </section>

      {/* 4. 녹음 & 타이머 컨트롤 */}
      <section
        aria-label="녹음 및 타이머"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <div
              role="group"
              aria-label="목표 발화 시간 선택"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
            >
              {([60, 75, 90] as PracticeTargetSeconds[]).map((sec) => {
                const active = timer.targetSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={isBusyRecording}
                    onClick={() => timer.setTargetSeconds(sec)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      active
                        ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {sec}초
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 font-mono">
            <span
              className={`text-2xl font-bold tabular-nums sm:text-3xl ${
                timer.isStage1Passed
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : recorder.isRecording
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatSeconds(timer.elapsedSec)}
            </span>
            <span className="text-sm font-medium text-slate-400 dark:text-slate-500">
              / {formatSeconds(timer.targetSeconds)}
            </span>
          </div>
        </div>

        {/* 실시간 경과 시간 프로그레스 바 + 45초 지점 마커 */}
        <div className="mt-4">
          <div className="relative h-3.5 w-full overflow-visible rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                timer.isStage1Passed
                  ? 'bg-emerald-500'
                  : 'bg-indigo-600 dark:bg-indigo-500'
              }`}
              style={{ width: `${timer.progressPercent}%` }}
            />
            <div
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${marker45Percent}%` }}
            >
              <div className="h-5 w-0.5 rounded-full bg-amber-500 shadow-xs dark:bg-amber-400" />
            </div>
          </div>

          <div className="relative mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
            <span>0초</span>
            <span
              className="absolute -translate-x-1/2 font-semibold text-amber-600 dark:text-amber-400"
              style={{ left: `${marker45Percent}%` }}
            >
              45초 기준
            </span>
            <span>{timer.targetSeconds}초</span>
          </div>

          <div className="mt-2 flex min-h-5 items-center justify-center">
            {timer.isTargetReached ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                목표 시간({timer.targetSeconds}초) 달성! 자연스럽게 마무리하세요.
              </span>
            ) : timer.isStage1Passed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                최소 기준(45초) 통과! 결론까지 이어가세요.
              </span>
            ) : recorder.isRecording ? (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                45초 기준까지 {Math.max(0, STAGE1_PASS_SECONDS - timer.elapsedSec)}초 남음
              </span>
            ) : null}
          </div>
        </div>

        {recorder.error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{recorder.error}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col items-center gap-3">
          {recorder.status === 'recording' ? (
            <button
              type="button"
              onClick={handleStopRecording}
              className="flex h-16 w-full max-w-sm items-center justify-center gap-3 rounded-2xl bg-rose-600 px-6 text-base font-bold text-white shadow-md shadow-rose-600/25 transition hover:bg-rose-500 active:scale-[0.98]"
            >
              <span className="relative flex h-3.5 w-3.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-white" />
              </span>
              <Square className="h-5 w-5 fill-current" />
              <span>녹음 중지</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={recorder.status === 'requesting' || !recorder.isSupported}
              className="flex h-16 w-full max-w-sm items-center justify-center gap-3 rounded-2xl bg-indigo-600 px-6 text-base font-bold text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {recorder.status === 'requesting' ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>마이크 권한 확인 중...</span>
                </>
              ) : !recorder.isSupported ? (
                <>
                  <MicOff className="h-5 w-5" />
                  <span>녹음 미지원 브라우저</span>
                </>
              ) : (
                <>
                  <Mic className="h-5 w-5" />
                  <span>
                    {recorder.status === 'stopped' ? '다시 녹음하기' : '녹음 시작'}
                  </span>
                </>
              )}
            </button>
          )}

          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            {recorder.status === 'recording'
              ? '말이 끊기면 만능 필러(Well, to be honest / Come to think of it)로 이어가세요.'
              : '버튼을 누르고 3단 뼈대에 맞춰 끊김 없이 말해보세요.'}
          </p>
        </div>
      </section>

      {/* 5. 녹음 중지 후 자가 점검 · STT 스크립트 · AI 첨삭 복사 · 저장 패널 */}
      {recorder.status === 'stopped' && recorder.audioUrl && (
        <section
          aria-label="녹음 재생 및 자가 점검"
          className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-900/70 dark:bg-slate-900/90 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                내 발화 다시 듣기 &amp; 시제·구조 점검
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              {matcher.maxSilenceSec > 0 && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    matcher.maxSilenceSec >= 3
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                  }`}
                >
                  최대 침묵 {matcher.maxSilenceSec.toFixed(1)}초
                </span>
              )}
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                녹음 {formatSeconds(timer.elapsedSec)}
              </span>
            </div>
          </div>

          <div className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <audio
              controls
              src={recorder.audioUrl}
              className="w-full"
              preload="metadata"
            />
          </div>

          {/* STT 인식 스크립트 & 원클릭 AI 첨삭 프롬프트 복사 */}
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                STT 발화 스크립트 (과거 시제 이탈 점검)
              </span>

              <button
                type="button"
                onClick={handleCopyAiPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-indigo-500 active:scale-[0.98]"
              >
                {promptCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>첨삭 프롬프트 복사됨!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>AI 시제·AL 첨삭 프롬프트 복사</span>
                  </>
                )}
              </button>
            </div>

            {matcher.transcript.trim() ? (
              <p className="mt-2 rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {matcher.transcript.trim()}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                인식된 실시간 STT 텍스트가 없습니다. 위 복사 버튼을 눌러
                ChatGPT·Gemini 앱에 오디오 또는 내용을 붙여넣어 AL 첨삭을
                받으세요.
              </p>
            )}
          </div>

          {/* Exit Gate 체크리스트 */}
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                세션 통과 체크리스트
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  selfCheckPassed
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {selfCheckPassed ? '통과 기준 충족' : '체크 진행 중'}
              </span>
            </div>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-indigo-700">
              <input
                type="checkbox"
                checked={checkDuration}
                disabled={savedSessionId !== null}
                onChange={(e) => setCheckDuration(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-60"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                45초 이상 끊김 없이 3단 뼈대로 완주했는가
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-indigo-700">
              <input
                type="checkbox"
                checked={checkPhrasalVerb}
                disabled={savedSessionId !== null}
                onChange={(e) => setCheckPhrasalVerb(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-60"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                미션 구동사 1개 이상 자연스럽게 사용했는가
              </span>
            </label>
          </div>

          {/* 한 줄 메모 */}
          <div className="mt-4">
            <label
              htmlFor="practice-memo"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              시제·교정 한 줄 메모 (오늘의 복기 미션 반영)
            </label>
            <input
              id="practice-memo"
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              disabled={savedSessionId !== null}
              placeholder="예: went 대신 go라고 말한 부분 3회 재발화 완료"
              maxLength={140}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* 저장 & 다음 액션 버튼 */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            {savedSessionId === null ? (
              <button
                type="button"
                onClick={handleSaveSession}
                disabled={isSaving}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>저장 중...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>녹음 기록 &amp; 성취도 저장하기</span>
                  </>
                )}
              </button>
            ) : (
              <div className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>성취도에 반영됨 (#{savedSessionId})</span>
              </div>
            )}

            <button
              type="button"
              onClick={resetAttemptState}
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              초기화
            </button>

            {savedSessionId !== null && (
              <button
                type="button"
                onClick={handlePickRandomQuestion}
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                <Shuffle className="h-4 w-4" />
                다음 질문
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
