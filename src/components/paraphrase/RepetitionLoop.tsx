import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Layers,
  Mic,
  Plus,
  RotateCcw,
  Save,
  Shuffle,
  Sparkles,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  SEED_PHRASAL_VERBS,
  SEED_QUESTIONS,
  SEED_SKELETON_TEMPLATES,
  SEED_TOPICS,
} from '../../data';
import {
  deleteRepetitionSession,
  getRepetitionSessionsLatest,
  saveParaphraseChunk,
  saveRepetitionSession,
} from '../../db/paraphraseRepository';
import { saveSession } from '../../db/sessionRepository';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { usePracticeTimer } from '../../hooks/usePracticeTimer';
import type {
  Question,
  QuestionCategoryGroup,
  SurveyCategoryId,
} from '../../types/opic';
import type {
  ParaphraseStrategy,
  RepetitionRound,
  RepetitionSession,
  StuckPhraseReframe,
} from '../../types/paraphrase';
import { matchesCategoryGroup } from '../../utils/roadmapEngine';

export interface RepetitionLoopProps {
  onSaved?: () => void;
}

type WizardStep =
  | 'round1'
  | 'reframing'
  | 'round2'
  | 'round3'
  | 'round4'
  | 'summary';

const STEP_META: { id: WizardStep; label: string; shortLabel: string }[] = [
  { id: 'round1', label: 'Round 1', shortLabel: 'R1' },
  { id: 'reframing', label: '재포장', shortLabel: '재포장' },
  { id: 'round2', label: 'Round 2', shortLabel: 'R2' },
  { id: 'round3', label: 'Round 3', shortLabel: 'R3' },
  { id: 'round4', label: 'Round 4', shortLabel: 'R4' },
  { id: 'summary', label: '완료 비교', shortLabel: '완료' },
];

const CATEGORY_LABELS: Record<QuestionCategoryGroup, string> = {
  ALL: '전체 유형',
  BASIC: '묘사 · 루틴',
  PAST: '과거 경험',
  ROLEPLAY: '롤플레이',
  COMPARISON: '비교 · 이슈',
};

const TOPIC_BY_ID = new Map(SEED_TOPICS.map((t) => [t.id, t]));
const QUESTION_BY_ID = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));
const PHRASAL_VERB_BY_ID = new Map(SEED_PHRASAL_VERBS.map((pv) => [pv.id, pv]));
const SKELETON_BY_TYPE = new Map(
  SEED_SKELETON_TEMPLATES.map((tpl) => [tpl.questionType, tpl]),
);

interface DraftStuckPhrase {
  id: string;
  korean: string;
  englishReframe: string;
  strategy: ParaphraseStrategy;
}

function createEmptyDraftPhrase(): DraftStuckPhrase {
  return {
    id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    korean: '',
    englishReframe: '',
    strategy: 'emotion_reason',
  };
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}.${dd} ${hh}:${mi}`;
}

export function RepetitionLoop({ onSaved }: RepetitionLoopProps) {
  // 질문 선택 필터
  const [topicFilter, setTopicFilter] = useState<'ALL' | SurveyCategoryId>(
    'ALL',
  );
  const [categoryFilter, setCategoryFilter] =
    useState<QuestionCategoryGroup>('ALL');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    SEED_QUESTIONS[0]?.id ?? '',
  );
  const [showGuide, setShowGuide] = useState(false);

  // 위자드 상태
  const [step, setStep] = useState<WizardStep>('round1');
  const [rounds, setRounds] = useState<Partial<Record<1 | 2 | 3 | 4, RepetitionRound>>>({});
  const [currentFluencyScore, setCurrentFluencyScore] = useState<number>(3);
  const [draftPhrases, setDraftPhrases] = useState<DraftStuckPhrase[]>([
    createEmptyDraftPhrase(),
  ]);
  const [autoSaveChunks, setAutoSaveChunks] = useState(true);
  const [linkToMainSessions, setLinkToMainSessions] = useState(true);
  const [memo, setMemo] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 최근 완료된 4회 반복 세션 목록
  const [recentSessions, setRecentSessions] = useState<RepetitionSession[]>([]);

  // Round 1, Round 4 오디오 Object URL 관리 (언마운트/초기화 시 반드시 revoke)
  const [round1AudioUrl, setRound1AudioUrl] = useState<string | null>(null);
  const [round4AudioUrl, setRound4AudioUrl] = useState<string | null>(null);
  const round1UrlRef = useRef<string | null>(null);
  const round4UrlRef = useRef<string | null>(null);

  const recorder = useAudioRecorder();
  const timer = usePracticeTimer(90);

  const revokeUrlRef = useCallback(
    (
      ref: React.MutableRefObject<string | null>,
      setter: (v: string | null) => void,
    ) => {
      if (ref.current) {
        URL.revokeObjectURL(ref.current);
        ref.current = null;
      }
      setter(null);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (round1UrlRef.current) {
        URL.revokeObjectURL(round1UrlRef.current);
        round1UrlRef.current = null;
      }
      if (round4UrlRef.current) {
        URL.revokeObjectURL(round4UrlRef.current);
        round4UrlRef.current = null;
      }
    };
  }, []);

  const loadRecentSessions = useCallback(async () => {
    try {
      const list = await getRepetitionSessionsLatest(5);
      setRecentSessions(list);
    } catch {
      // 무시
    }
  }, []);

  useEffect(() => {
    void loadRecentSessions();
  }, [loadRecentSessions]);

  const filteredQuestions = useMemo(() => {
    return SEED_QUESTIONS.filter((q) => {
      if (topicFilter !== 'ALL' && q.topicId !== topicFilter) return false;
      if (!matchesCategoryGroup(q.type, categoryFilter)) return false;
      return true;
    });
  }, [topicFilter, categoryFilter]);

  const currentQuestion: Question = useMemo(() => {
    const found = filteredQuestions.find((q) => q.id === selectedQuestionId);
    return found ?? filteredQuestions[0] ?? SEED_QUESTIONS[0];
  }, [filteredQuestions, selectedQuestionId]);

  const recommendedPhrasalVerbs = useMemo(() => {
    return currentQuestion.recommendedPhrasalVerbIds
      .map((id) => PHRASAL_VERB_BY_ID.get(id))
      .filter((pv): pv is NonNullable<typeof pv> => Boolean(pv));
  }, [currentQuestion]);

  const skeletonTemplate = useMemo(
    () => SKELETON_BY_TYPE.get(currentQuestion.type),
    [currentQuestion.type],
  );

  const activeRoundNumber: 1 | 2 | 3 | 4 | null =
    step === 'round1'
      ? 1
      : step === 'round2'
        ? 2
        : step === 'round3'
          ? 3
          : step === 'round4'
            ? 4
            : null;

  const validStuckPhrases: StuckPhraseReframe[] = useMemo(() => {
    return draftPhrases
      .filter((p) => p.korean.trim() && p.englishReframe.trim())
      .map((p) => ({
        korean: p.korean.trim(),
        englishReframe: p.englishReframe.trim(),
        strategy: p.strategy,
      }));
  }, [draftPhrases]);

  const resetEntireLoop = () => {
    recorder.resetRecording();
    timer.reset();
    revokeUrlRef(round1UrlRef, setRound1AudioUrl);
    revokeUrlRef(round4UrlRef, setRound4AudioUrl);
    setRounds({});
    setCurrentFluencyScore(3);
    setDraftPhrases([createEmptyDraftPhrase()]);
    setMemo('');
    setSavedBanner(null);
    setSaveError(null);
    setStep('round1');
  };

  const handleSelectQuestion = (qId: string) => {
    setSelectedQuestionId(qId);
    resetEntireLoop();
  };

  const handleRandomQuestion = () => {
    if (filteredQuestions.length <= 1) return;
    let candidate = currentQuestion;
    while (candidate.id === currentQuestion.id) {
      candidate =
        filteredQuestions[Math.floor(Math.random() * filteredQuestions.length)];
    }
    handleSelectQuestion(candidate.id);
  };

  const handleToggleRecording = async () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
      timer.stop();
      return;
    }

    timer.reset();
    const started = await recorder.startRecording();
    if (started) {
      timer.start();
    }
  };

  const handleCompleteCurrentRound = () => {
    if (!activeRoundNumber) return;
    if (recorder.isRecording) {
      recorder.stopRecording();
      timer.stop();
    }

    const durationSec = Math.max(1, timer.elapsedSec);
    const keepAudio = activeRoundNumber === 1 || activeRoundNumber === 4;
    const blob = keepAudio && recorder.audioBlob ? recorder.audioBlob : undefined;
    const mimeType = keepAudio && blob ? recorder.mimeType : undefined;

    if (activeRoundNumber === 1 && blob) {
      revokeUrlRef(round1UrlRef, setRound1AudioUrl);
      const nextUrl = URL.createObjectURL(blob);
      round1UrlRef.current = nextUrl;
      setRound1AudioUrl(nextUrl);
    } else if (activeRoundNumber === 4 && blob) {
      revokeUrlRef(round4UrlRef, setRound4AudioUrl);
      const nextUrl = URL.createObjectURL(blob);
      round4UrlRef.current = nextUrl;
      setRound4AudioUrl(nextUrl);
    }

    const roundData: RepetitionRound = {
      roundNumber: activeRoundNumber,
      durationSec,
      fluencyScore: currentFluencyScore,
      audioBlob: blob,
      mimeType,
    };

    setRounds((prev) => ({
      ...prev,
      [activeRoundNumber]: roundData,
    }));

    recorder.resetRecording();
    timer.reset();
    setCurrentFluencyScore(Math.min(5, currentFluencyScore + 1));

    if (activeRoundNumber === 1) setStep('reframing');
    else if (activeRoundNumber === 2) setStep('round3');
    else if (activeRoundNumber === 3) setStep('round4');
    else if (activeRoundNumber === 4) setStep('summary');
  };

  const handleAddDraftPhrase = () => {
    if (draftPhrases.length >= 3) return;
    setDraftPhrases((prev) => [...prev, createEmptyDraftPhrase()]);
  };

  const handleRemoveDraftPhrase = (id: string) => {
    if (draftPhrases.length <= 1) return;
    setDraftPhrases((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateDraftPhrase = (
    id: string,
    patch: Partial<Omit<DraftStuckPhrase, 'id'>>,
  ) => {
    setDraftPhrases((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleSaveSession = async () => {
    const completedRounds = ([1, 2, 3, 4] as const)
      .map((n) => rounds[n])
      .filter((r): r is RepetitionRound => Boolean(r));

    if (completedRounds.length === 0) {
      setSaveError('저장할 라운드 기록이 없습니다.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setSavedBanner(null);

    try {
      let linkedSessionId: number | undefined;
      const round4 = rounds[4];

      if (linkToMainSessions && round4) {
        linkedSessionId = await saveSession({
          questionId: currentQuestion.id,
          topicId: currentQuestion.topicId,
          questionType: currentQuestion.type,
          durationSec: round4.durationSec,
          targetPhrasalVerbs: [...currentQuestion.recommendedPhrasalVerbIds],
          usedPhrasalVerbs: [],
          audioBlob: round4.audioBlob,
          mimeType: round4.mimeType ?? 'audio/webm',
          selfCheckPassed: round4.durationSec >= 45,
          memo:
            memo.trim() ||
            `[4회 반복 완료] 재포장 표현 ${validStuckPhrases.length}개 적용`,
        });
      }

      if (autoSaveChunks && validStuckPhrases.length > 0) {
        for (const phrase of validStuckPhrases) {
          await saveParaphraseChunk({
            koreanExpression: phrase.korean,
            englishParaphrase: phrase.englishReframe,
            strategy: phrase.strategy,
            topicId: currentQuestion.topicId,
            questionId: currentQuestion.id,
            sourceMode: 'repeat_4x',
          });
        }
      }

      await saveRepetitionSession({
        questionId: currentQuestion.id,
        topicId: currentQuestion.topicId,
        stuckPhrases: validStuckPhrases,
        rounds: completedRounds,
        linkedSessionId,
        memo: memo.trim() || undefined,
      });

      setSavedBanner(
        linkedSessionId
          ? '4회 반복 세션, 내 표현함, 메인 학습 기록에 모두 저장되었습니다!'
          : '4회 반복 세션이 저장되었습니다!',
      );
      await loadRecentSessions();
      onSaved?.();
    } catch {
      setSaveError('세션 저장 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRecent = async (id: number) => {
    await deleteRepetitionSession(id);
    await loadRecentSessions();
  };

  const currentStepIndex = STEP_META.findIndex((s) => s.id === step);
  const maxRoundDuration = Math.max(
    1,
    ...([1, 2, 3, 4] as const).map((n) => rounds[n]?.durationSec ?? 0),
  );

  const showStickyBanner =
    (step === 'round2' || step === 'round3' || step === 'round4') &&
    validStuckPhrases.length > 0;

  return (
    <div className="space-y-5">
      {/* 상단 5단계 스텝퍼 */}
      <nav
        aria-label="4회 반복 진행 단계"
        className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <ol className="grid grid-cols-6 gap-1">
          {STEP_META.map((item, idx) => {
            const isCurrent = item.id === step;
            const isDone = idx < currentStepIndex;
            return (
              <li
                key={item.id}
                className={`flex flex-col items-center justify-center rounded-xl px-1 py-2 text-center transition ${
                  isCurrent
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : isDone
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-slate-50 text-slate-400 dark:bg-slate-800/60 dark:text-slate-500'
                }`}
              >
                <span className="text-[11px] font-bold sm:hidden">
                  {item.shortLabel}
                </span>
                <span className="hidden text-xs font-bold sm:inline">
                  {item.label}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Round 2~4 Sticky Banner: 재포장한 영어식 풀이 고정 노출 */}
      {showStickyBanner && (
        <div className="sticky top-[3.75rem] z-10 rounded-2xl border border-indigo-300 bg-indigo-50/95 p-3.5 shadow-md backdrop-blur-md dark:border-indigo-700/80 dark:bg-indigo-950/95 md:top-[4.25rem]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              재포장 표현 고정 배너 (보면서 막힘없이 말하기)
            </span>
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
              {step.toUpperCase()}
            </span>
          </div>
          <div className="space-y-1.5">
            {validStuckPhrases.map((phrase, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-xl bg-white/90 px-3 py-2 text-xs dark:bg-slate-900/90"
              >
                <span className="font-bold text-slate-500 dark:text-slate-400">
                  {phrase.korean}
                </span>
                <ArrowRight className="inline h-3 w-3 shrink-0 text-indigo-500" />
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  {phrase.englishReframe}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 질문 선택기 (Round 1 단계에서만 변경 가능, 이후에는 현재 질문 요약 표시) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {step === 'round1' && (
          <div className="mb-4 space-y-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                OPIc 질문 선택 ({filteredQuestions.length}개)
              </span>
              <button
                type="button"
                onClick={handleRandomQuestion}
                disabled={filteredQuestions.length <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Shuffle className="h-3.5 w-3.5" />
                랜덤 질문
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                aria-label="서베이 주제 선택"
                value={topicFilter}
                onChange={(e) => {
                  const next = e.target.value as 'ALL' | SurveyCategoryId;
                  setTopicFilter(next);
                  const firstMatch = SEED_QUESTIONS.find(
                    (q) =>
                      (next === 'ALL' || q.topicId === next) &&
                      matchesCategoryGroup(q.type, categoryFilter),
                  );
                  if (firstMatch) handleSelectQuestion(firstMatch.id);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ALL">전체 주제 (8)</option>
                {SEED_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameKo}
                  </option>
                ))}
              </select>

              <select
                aria-label="질문 유형 선택"
                value={categoryFilter}
                onChange={(e) => {
                  const next = e.target.value as QuestionCategoryGroup;
                  setCategoryFilter(next);
                  const firstMatch = SEED_QUESTIONS.find(
                    (q) =>
                      (topicFilter === 'ALL' || q.topicId === topicFilter) &&
                      matchesCategoryGroup(q.type, next),
                  );
                  if (firstMatch) handleSelectQuestion(firstMatch.id);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {(Object.keys(CATEGORY_LABELS) as QuestionCategoryGroup[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {CATEGORY_LABELS[key]}
                    </option>
                  ),
                )}
              </select>

              <select
                aria-label="질문 선택"
                value={currentQuestion.id}
                onChange={(e) => handleSelectQuestion(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {filteredQuestions.map((q) => (
                  <option key={q.id} value={q.id}>
                    [{TOPIC_BY_ID.get(q.topicId)?.nameKo ?? q.topicId}]{' '}
                    {q.promptKoHint}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* 선택된 질문 카드 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
            {TOPIC_BY_ID.get(currentQuestion.topicId)?.nameKo ??
              currentQuestion.topicId}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            목표 {currentQuestion.targetSeconds}초
          </span>
        </div>

        <h2 className="mt-2.5 text-base font-bold leading-relaxed text-slate-900 dark:text-white sm:text-lg">
          {currentQuestion.promptEn}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {currentQuestion.promptKoHint}
        </p>

        {/* 3단 뼈대 & 추천 구동사 보조 가이드 토글 */}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            <Layers className="h-3.5 w-3.5" />
            3단 뼈대 &amp; 추천 구동사 가이드 {showGuide ? '접기' : '보기'}
            {showGuide ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showGuide && (
            <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              {skeletonTemplate && (
                <p className="font-bold text-slate-700 dark:text-slate-200">
                  {skeletonTemplate.titleKo}
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                  <div className="font-bold text-indigo-600 dark:text-indigo-400">
                    1. 도입 (Intro)
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {currentQuestion.skeletonHints.intro}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                  <div className="font-bold text-indigo-600 dark:text-indigo-400">
                    2. 본론 (Body)
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {currentQuestion.skeletonHints.body}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                  <div className="font-bold text-indigo-600 dark:text-indigo-400">
                    3. 마무리 (Conclusion)
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {currentQuestion.skeletonHints.conclusion}
                  </p>
                </div>
              </div>
              {recommendedPhrasalVerbs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">
                    추천 구동사:
                  </span>
                  {recommendedPhrasalVerbs.map((pv) => (
                    <span
                      key={pv.id}
                      className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                    >
                      {pv.expression} ({pv.meaningKo})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 단계별 메인 액션 카드 */}
      {activeRoundNumber !== null && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Round {activeRoundNumber}{' '}
                {activeRoundNumber === 1
                  ? '— 자유 발화 (막혀도 끝까지)'
                  : activeRoundNumber === 4
                    ? '— 최종 자동화 발화 (오디오 저장)'
                    : '— 재포장 표현으로 반복 발화'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeRoundNumber === 1
                  ? '1~2분간 멈추지 않고 끝까지 말해 보세요. 막힌 표현은 다음 단계에서 재포장합니다.'
                  : '상단 고정 배너의 영어식 풀이를 그대로 입에 붙여 같은 이야기를 더 매끄럽게 말하세요.'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-bold tabular-nums text-slate-800 dark:bg-slate-800 dark:text-slate-100">
              <Timer className="h-4 w-4 text-indigo-500" />
              {formatDuration(timer.elapsedSec)}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={recorder.status === 'requesting'}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-50 ${
                recorder.isRecording
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {recorder.isRecording ? (
                <>
                  <Square className="h-4 w-4 fill-current" />
                  Round {activeRoundNumber} 녹음 중지
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  {recorder.audioUrl
                    ? `Round ${activeRoundNumber} 다시 녹음`
                    : `Round ${activeRoundNumber} 녹음 시작`}
                </>
              )}
            </button>

            {(recorder.audioUrl || timer.elapsedSec > 0) &&
              !recorder.isRecording && (
                <button
                  type="button"
                  onClick={() => {
                    recorder.resetRecording();
                    timer.reset();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" />
                  다시하기
                </button>
              )}
          </div>

          {recorder.error && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{recorder.error}</span>
            </div>
          )}

          {recorder.audioUrl && !recorder.isRecording && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Round {activeRoundNumber} 녹음 확인 ({timer.elapsedSec}초)
              </p>
              <audio controls src={recorder.audioUrl} className="h-9 w-full" />
            </div>
          )}

          {/* 유창성 자가 평가 & 다음 단계 버튼 */}
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                절 중간 멈춤 감소 체감도 (1~5점)
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setCurrentFluencyScore(score)}
                    className={`h-8 w-8 rounded-lg text-xs font-bold transition ${
                      currentFluencyScore === score
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCompleteCurrentRound}
              disabled={recorder.isRecording || timer.elapsedSec === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {activeRoundNumber === 1
                ? '재포장(Reframing)으로 이동'
                : activeRoundNumber === 4
                  ? '완료 비교 리포트 보기'
                  : `Round ${activeRoundNumber + 1}로 이동`}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Reframing 단계 */}
      {step === 'reframing' && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            1분 재포장 (Reframing)
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Round 1에서 막혔던 한국어 표현 1~3개를 적고, 쉬운 영어식 풀이로
            바꿔 두면 Round 2~4 동안 화면 상단에 고정됩니다.
          </p>

          {round1AudioUrl && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Headphones className="h-3.5 w-3.5 text-indigo-500" />
                Round 1 녹음 짧게 확인하기 ({rounds[1]?.durationSec ?? 0}초)
              </p>
              <audio controls src={round1AudioUrl} className="h-9 w-full" />
            </div>
          )}

          <div className="mt-4 space-y-3">
            {draftPhrases.map((phrase, idx) => (
              <div
                key={phrase.id}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    막힌 표현 #{idx + 1}
                  </span>
                  {draftPhrases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftPhrase(phrase.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-500 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      삭제
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={phrase.korean}
                    onChange={(e) =>
                      handleUpdateDraftPhrase(phrase.id, {
                        korean: e.target.value,
                      })
                    }
                    placeholder="막힌 한국어 표현 (예: 섭섭하다)"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateDraftPhrase(phrase.id, {
                          strategy: 'emotion_reason',
                        })
                      }
                      className={`flex-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        phrase.strategy === 'emotion_reason'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      감정 + 이유
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateDraftPhrase(phrase.id, {
                          strategy: 'action_scene',
                        })
                      }
                      className={`flex-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        phrase.strategy === 'action_scene'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      행동 묘사
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={phrase.englishReframe}
                  onChange={(e) =>
                    handleUpdateDraftPhrase(phrase.id, {
                      englishReframe: e.target.value,
                    })
                  }
                  placeholder="영어식 풀이 Chunk (예: I felt disappointed because I expected more.)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            {draftPhrases.length < 3 ? (
              <button
                type="button"
                onClick={handleAddDraftPhrase}
                className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300"
              >
                <Plus className="h-3.5 w-3.5" />
                막힌 표현 추가 ({draftPhrases.length}/3)
              </button>
            ) : (
              <span className="text-xs text-slate-400">
                최대 3개까지 입력할 수 있습니다.
              </span>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoSaveChunks}
                onChange={(e) => setAutoSaveChunks(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              완료 시 내 표현함에 자동 저장
            </label>
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => setStep('round2')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Round 2 반복 시작하기
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* 완료 요약 및 Round 1 vs Round 4 비교 리포트 */}
      {step === 'summary' && (
        <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
                <BarChart3 className="h-5 w-5 text-emerald-500" />
                4회 반복 완료 리포트
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Round 1과 Round 4의 발화 시간 및 음성을 비교해 보세요.
              </p>
            </div>
            <button
              type="button"
              onClick={resetEntireLoop}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              새 질문으로 다시하기
            </button>
          </div>

          {/* Round 1~4 발화 시간 변화 바 차트 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="mb-3 text-xs font-bold text-slate-700 dark:text-slate-200">
              회차별 발화 시간 &amp; 유창성 체감 변화
            </p>
            <div className="space-y-2.5">
              {([1, 2, 3, 4] as const).map((num) => {
                const r = rounds[num];
                const sec = r?.durationSec ?? 0;
                const widthPct = Math.max(
                  8,
                  Math.round((sec / maxRoundDuration) * 100),
                );
                return (
                  <div key={num} className="flex items-center gap-3">
                    <span className="w-16 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300">
                      Round {num}
                    </span>
                    <div className="h-6 flex-1 overflow-hidden rounded-lg bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`flex h-full items-center justify-end rounded-lg px-2 text-[11px] font-bold text-white transition-all ${
                          num === 4 ? 'bg-emerald-600' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      >
                        {sec}초
                      </div>
                    </div>
                    <span className="w-14 shrink-0 text-right text-xs font-semibold text-slate-500 dark:text-slate-400">
                      유창성 {r?.fluencyScore ?? '-'}/5
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Round 1 vs Round 4 오디오 비교 재생 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                Round 1 (처음 자유 발화 · {rounds[1]?.durationSec ?? 0}초)
              </p>
              {round1AudioUrl ? (
                <audio controls src={round1AudioUrl} className="h-9 w-full" />
              ) : (
                <p className="text-xs text-slate-400">녹음된 오디오 없음</p>
              )}
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <p className="mb-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Round 4 (최종 자동화 · {rounds[4]?.durationSec ?? 0}초)
              </p>
              {round4AudioUrl ? (
                <audio controls src={round4AudioUrl} className="h-9 w-full" />
              ) : (
                <p className="text-xs text-slate-400">녹음된 오디오 없음</p>
              )}
            </div>
          </div>

          {/* 메모 & 저장 옵션 */}
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <textarea
              rows={2}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="오늘 4회 반복에서 느낀 변화나 다음에 챙길 표현을 메모하세요 (선택)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={linkToMainSessions}
                onChange={(e) => setLinkToMainSessions(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Round 4 기록을 메인 학습 기록(sessions) 및 로드맵 진척도에도 반영
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleSaveSession()}
                disabled={isSaving || Boolean(savedBanner)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {savedBanner ? (
                  <>
                    <Check className="h-4 w-4" />
                    저장 완료
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    {isSaving ? '저장 중...' : '4회 반복 세션 저장'}
                  </>
                )}
              </button>

              {saveError && (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {saveError}
                </span>
              )}
              {savedBanner && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  {savedBanner}
                </span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 최근 완료한 4회 반복 세션 이력 */}
      {recentSessions.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            최근 4회 반복 완료 기록 ({recentSessions.length})
          </h3>
          <ul className="mt-3 space-y-2">
            {recentSessions.map((session) => {
              const q = QUESTION_BY_ID.get(session.questionId);
              const r1 = session.rounds.find((r) => r.roundNumber === 1);
              const r4 = session.rounds.find((r) => r.roundNumber === 4);
              return (
                <li
                  key={session.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-bold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                        {TOPIC_BY_ID.get(session.topicId)?.nameKo ??
                          session.topicId}
                      </span>
                      <span className="text-slate-400">
                        {formatDateTime(session.createdAt)}
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        R1 {r1?.durationSec ?? 0}초 → R4 {r4?.durationSec ?? 0}초
                      </span>
                    </div>
                    <p className="mt-1 truncate font-medium text-slate-700 dark:text-slate-200">
                      {q?.promptKoHint ?? session.questionId}
                    </p>
                    {session.stuckPhrases.length > 0 && (
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        재포장:{' '}
                        {session.stuckPhrases
                          .map((p) => `${p.korean} → ${p.englishReframe}`)
                          .join(' / ')}
                      </p>
                    )}
                  </div>
                  {session.id !== undefined && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteRecent(session.id!)}
                      aria-label="세션 삭제"
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
