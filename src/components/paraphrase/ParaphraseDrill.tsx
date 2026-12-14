import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lightbulb,
  Mic,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Timer,
} from 'lucide-react';
import {
  KOREAN_PROMPT_CARDS,
  SEED_PHRASAL_VERBS,
  SEED_TOPICS,
} from '../../data';
import { saveParaphraseChunk } from '../../db/paraphraseRepository';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { usePracticeTimer } from '../../hooks/usePracticeTimer';
import type { SurveyCategoryId } from '../../types/opic';
import type { ParaphraseStrategy } from '../../types/paraphrase';

export interface ParaphraseDrillProps {
  onChunkSaved?: () => void;
}

const TOPIC_BY_ID = new Map(SEED_TOPICS.map((t) => [t.id, t]));
const PHRASAL_VERB_BY_ID = new Map(SEED_PHRASAL_VERBS.map((pv) => [pv.id, pv]));

const STRATEGY_OPTIONS: {
  value: ParaphraseStrategy;
  labelKo: string;
  descKo: string;
}[] = [
  {
    value: 'emotion_reason',
    labelKo: '공식 1 · 감정 + 이유',
    descKo: '감정 1단어 + because / when',
  },
  {
    value: 'action_scene',
    labelKo: '공식 2 · 행동 장면화',
    descKo: '추상어 대신 구체적 동작 묘사',
  },
];

export function ParaphraseDrill({ onChunkSaved }: ParaphraseDrillProps) {
  const [selectedTopic, setSelectedTopic] = useState<'ALL' | SurveyCategoryId>(
    'ALL',
  );
  const [cardIndex, setCardIndex] = useState(0);

  // 아코디언 상태 (기본 닫힘)
  const [openEmotionHint, setOpenEmotionHint] = useState(false);
  const [openActionHint, setOpenActionHint] = useState(false);
  const [openSampleChunks, setOpenSampleChunks] = useState(false);

  // 사용자 풀이 저장 상태
  const [strategy, setStrategy] =
    useState<ParaphraseStrategy>('emotion_reason');
  const [englishInput, setEnglishInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const recorder = useAudioRecorder();
  const timer = usePracticeTimer(30);

  const filteredCards = useMemo(() => {
    if (selectedTopic === 'ALL') return KOREAN_PROMPT_CARDS;
    return KOREAN_PROMPT_CARDS.filter((card) =>
      card.topicIds.includes(selectedTopic),
    );
  }, [selectedTopic]);

  const safeIndex =
    filteredCards.length > 0 ? cardIndex % filteredCards.length : 0;
  const currentCard = filteredCards[safeIndex] ?? KOREAN_PROMPT_CARDS[0];

  const linkedPhrasalVerbs = useMemo(() => {
    if (!currentCard.linkedPhrasalVerbIds?.length) return [];
    return currentCard.linkedPhrasalVerbIds
      .map((id) => PHRASAL_VERB_BY_ID.get(id))
      .filter((pv): pv is NonNullable<typeof pv> => Boolean(pv));
  }, [currentCard]);

  // 30초 도달 시 녹음 중이면 자동 정지
  useEffect(() => {
    if (timer.isTargetReached && recorder.isRecording) {
      recorder.stopRecording();
      timer.stop();
    }
  }, [timer, recorder]);

  const resetCardInteraction = () => {
    recorder.resetRecording();
    timer.reset();
    setOpenEmotionHint(false);
    setOpenActionHint(false);
    setOpenSampleChunks(false);
    setEnglishInput('');
    setSaveNotice(null);
    setSaveError(null);
  };

  const handleSelectTopic = (topic: 'ALL' | SurveyCategoryId) => {
    setSelectedTopic(topic);
    setCardIndex(0);
    resetCardInteraction();
  };

  const handlePrev = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex(
      (prev) => (prev - 1 + filteredCards.length) % filteredCards.length,
    );
    resetCardInteraction();
  };

  const handleNext = () => {
    if (filteredCards.length <= 1) return;
    setCardIndex((prev) => (prev + 1) % filteredCards.length);
    resetCardInteraction();
  };

  const handleRandom = () => {
    if (filteredCards.length <= 1) return;
    let nextIdx = safeIndex;
    while (nextIdx === safeIndex) {
      nextIdx = Math.floor(Math.random() * filteredCards.length);
    }
    setCardIndex(nextIdx);
    resetCardInteraction();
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

  const handleResetDrill = () => {
    recorder.resetRecording();
    timer.reset();
  };

  const handleSaveChunk = async () => {
    const trimmed = englishInput.trim();
    if (!trimmed) {
      setSaveError('내가 만든 영어식 풀이를 1줄 이상 입력해 주세요.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const targetTopicId =
        selectedTopic !== 'ALL' ? selectedTopic : currentCard.topicIds[0];
      await saveParaphraseChunk({
        koreanExpression: currentCard.koreanExpression,
        englishParaphrase: trimmed,
        strategy,
        topicId: targetTopicId,
        sourceMode: 'drill_30s',
      });
      setEnglishInput('');
      setSaveNotice('내 표현함에 저장되었습니다!');
      onChunkSaved?.();
    } catch {
      setSaveError('저장 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setIsSaving(false);
    }
  };

  const remainingProgressPercent = Math.max(
    0,
    Math.min(100, Math.round((timer.remainingSec / 30) * 100)),
  );

  return (
    <div className="space-y-5">
      {/* 서베이 주제 필터 칩 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            서베이 주제 필터
          </h3>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {filteredCards.length}개 표현
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectTopic('ALL')}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              selectedTopic === 'ALL'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            전체 ({KOREAN_PROMPT_CARDS.length})
          </button>
          {SEED_TOPICS.map((topic) => {
            const count = KOREAN_PROMPT_CARDS.filter((c) =>
              c.topicIds.includes(topic.id as SurveyCategoryId),
            ).length;
            const isSelected = selectedTopic === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => handleSelectTopic(topic.id as SurveyCategoryId)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {topic.nameKo} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* 중앙 30초 드릴 카드 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        {/* 카드 네비게이션 바 */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
              {safeIndex + 1} / {filteredCards.length}
            </span>
            {currentCard.topicIds.map((tid) => (
              <span
                key={tid}
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {TOPIC_BY_ID.get(tid)?.nameKo ?? tid}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrev}
              disabled={filteredCards.length <= 1}
              aria-label="이전 표현"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRandom}
              disabled={filteredCards.length <= 1}
              aria-label="랜덤 표현"
              title="랜덤 표현"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Shuffle className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={filteredCards.length <= 1}
              aria-label="다음 표현"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 한국어 표현 & 상황 힌트 */}
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-5 text-center dark:border-indigo-900/50 dark:bg-indigo-950/30">
          <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            사전 없이 30초 안에 쉬운 영어로 우회 설명하세요
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            &ldquo;{currentCard.koreanExpression}&rdquo;
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {currentCard.contextHint}
          </p>
        </div>

        {/* 30초 카운트다운 프로그레스 바 */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <Timer className="h-4 w-4 text-indigo-500" />
              30초 제한 타이머
            </span>
            <span
              className={`tabular-nums ${
                timer.remainingSec <= 5 && timer.isRunning
                  ? 'text-rose-600 dark:text-rose-400'
                  : timer.isTargetReached
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {timer.isTargetReached
                ? '30초 완료!'
                : `남은 시간 ${timer.remainingSec}초`}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                timer.remainingSec <= 5 && timer.isRunning
                  ? 'bg-rose-500'
                  : timer.isTargetReached
                    ? 'bg-emerald-500'
                    : 'bg-indigo-600'
              }`}
              style={{ width: `${remainingProgressPercent}%` }}
            />
          </div>
        </div>

        {/* 녹음 컨트롤 */}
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
                녹음 중지 ({timer.elapsedSec}초)
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                {recorder.audioUrl ? '다시 30초 도전' : '30초 우회 녹음 시작'}
              </>
            )}
          </button>

          {(recorder.audioUrl || timer.elapsedSec > 0) &&
            !recorder.isRecording && (
              <button
                type="button"
                onClick={handleResetDrill}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                초기화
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
              방금 녹음한 우회 발화 ({timer.elapsedSec}초)
            </p>
            <audio controls src={recorder.audioUrl} className="h-9 w-full" />
          </div>
        )}
      </section>

      {/* 하단 2단계 힌트 + 예시 Chunk 아코디언 (기본 닫힘) */}
      <section className="space-y-2.5">
        {/* 공식 1 */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setOpenEmotionHint((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/60"
          >
            <span className="inline-flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              공식 1 — 감정 1단어 + 이유 힌트
            </span>
            {openEmotionHint ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
          {openEmotionHint && (
            <div className="border-t border-slate-100 bg-amber-50/40 px-4 py-3.5 text-sm dark:border-slate-800 dark:bg-amber-950/20">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                감정 단어(frustrated, disappointed, awkward, relieved, annoyed,
                proud) + because / when
              </p>
              <p className="mt-1.5 font-medium text-slate-800 dark:text-slate-100">
                {currentCard.hints.emotionReason}
              </p>
            </div>
          )}
        </div>

        {/* 공식 2 */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setOpenActionHint((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/60"
          >
            <span className="inline-flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-sky-500" />
              공식 2 — 형용사 → 동사 장면화 힌트
            </span>
            {openActionHint ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
          {openActionHint && (
            <div className="border-t border-slate-100 bg-sky-50/40 px-4 py-3.5 text-sm dark:border-slate-800 dark:bg-sky-950/20">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-300">
                추상적인 상태어 대신 &ldquo;누가 어떤 행동을 하는지&rdquo;
                장면으로 묘사하기
              </p>
              <p className="mt-1.5 font-medium text-slate-800 dark:text-slate-100">
                {currentCard.hints.actionScene}
              </p>
            </div>
          )}
        </div>

        {/* 예시 Chunk */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setOpenSampleChunks((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/60"
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-500" />
              예시 Chunk &amp; 연관 만능 구동사 보기
            </span>
            {openSampleChunks ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
          {openSampleChunks && (
            <div className="space-y-3 border-t border-slate-100 bg-indigo-50/30 px-4 py-3.5 dark:border-slate-800 dark:bg-indigo-950/20">
              <ul className="space-y-2">
                {currentCard.sampleChunks.map((chunk, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-xl bg-white p-3 text-sm font-medium text-slate-800 shadow-2xs dark:bg-slate-900 dark:text-slate-100"
                  >
                    <span>{chunk}</span>
                    <button
                      type="button"
                      onClick={() => setEnglishInput(chunk)}
                      className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/80 dark:text-indigo-300 dark:hover:bg-indigo-900/80"
                    >
                      입력창에 넣기
                    </button>
                  </li>
                ))}
              </ul>

              {linkedPhrasalVerbs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    연관 만능 구동사:
                  </span>
                  {linkedPhrasalVerbs.map((pv) => (
                    <span
                      key={pv.id}
                      title={`${pv.meaningKo} — ${pv.exampleEn}`}
                      className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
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

      {/* 내 영어식 풀이 저장 바 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <BookmarkPlus className="h-4 w-4 text-indigo-500" />
          내가 만든 영어식 풀이 저장
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          방금 입으로 꺼낸 &ldquo;{currentCard.koreanExpression}&rdquo;의 우회
          표현을 한 줄로 정리해 내 표현함에 저장하세요.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {STRATEGY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStrategy(opt.value)}
              className={`rounded-xl border px-3 py-2 text-left transition ${
                strategy === opt.value
                  ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/40'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {opt.labelKo}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {opt.descKo}
              </div>
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={englishInput}
            onChange={(e) => {
              setEnglishInput(e.target.value);
              if (saveError) setSaveError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isSaving) {
                void handleSaveChunk();
              }
            }}
            placeholder="예: I felt really proud of myself because I finished it."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-indigo-400"
          />
          <button
            type="button"
            onClick={() => void handleSaveChunk()}
            disabled={isSaving}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <BookmarkPlus className="h-4 w-4" />
            {isSaving ? '저장 중...' : '저장하기'}
          </button>
        </div>

        {saveError && (
          <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {saveError}
          </p>
        )}
        {saveNotice && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {saveNotice}
          </p>
        )}
      </section>
    </div>
  );
}
