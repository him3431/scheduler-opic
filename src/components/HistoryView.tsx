import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Layers,
  Mic,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SEED_PHRASAL_VERBS, SEED_QUESTIONS, SEED_TOPICS } from '../data';
import {
  deleteSession,
  getSessionsLatest,
  updateSession,
} from '../db/sessionRepository';
import type { PracticeSession, QuestionType } from '../types/opic';
import {
  exportSessionsToJson,
  importSessionsFromJson,
} from '../utils/backup';
import { markDailyReviewCompleted } from '../utils/dailyMissionProgress';
import { STORAGE_HYDRATED_EVENT } from '../utils/persistenceGuard';

const TOPIC_MAP = new Map(SEED_TOPICS.map((topic) => [topic.id, topic]));
const QUESTION_MAP = new Map(SEED_QUESTIONS.map((q) => [q.id, q]));
const PHRASAL_VERB_MAP = new Map(SEED_PHRASAL_VERBS.map((pv) => [pv.id, pv]));
const CORE_TOPIC_IDS = new Set(SEED_TOPICS.map((t) => t.id));

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  DESCRIPTION: '묘사',
  ROUTINE: '루틴',
  PAST_EXPERIENCE: '과거 경험',
  ROLEPLAY_ASK: '롤플레이 · 질문',
  ROLEPLAY_PROBLEM: '롤플레이 · 문제해결',
  COMPARISON_ISSUE: '비교 · 이슈',
};

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
}

interface AudioPlayerItemProps {
  audioBlob?: Blob;
  onPlay?: () => void;
}

/**
 * Blob에서 생성한 Object URL을 언마운트/교체 시 반드시 revokeObjectURL로 정리하는
 * 메모리 누수 방지 전용 인라인 오디오 플레이어 컴포넌트입니다.
 */
function AudioPlayerItem({ audioBlob, onPlay }: AudioPlayerItemProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!audioBlob || audioBlob.size === 0) {
      setObjectUrl(null);
      return;
    }

    const url = URL.createObjectURL(audioBlob);
    setObjectUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [audioBlob]);

  if (!objectUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
        <VolumeX className="h-3.5 w-3.5 shrink-0" />
        <span>저장된 오디오 없음 (JSON 백업에서 가져온 메타데이터 기록)</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
      <Volume2 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
      <audio
        controls
        src={objectUrl}
        preload="metadata"
        onPlay={onPlay}
        className="h-9 w-full"
      />
    </div>
  );
}

interface StatusBanner {
  type: 'success' | 'error';
  message: string;
}

export function HistoryView() {
  const [sessions, setSessions] = useState<PracticeSession[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedTopicId, setSelectedTopicId] = useState<string>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [editingMemoId, setEditingMemoId] = useState<number | null>(null);
  const [draftMemo, setDraftMemo] = useState<string>('');
  const [savingMemoId, setSavingMemoId] = useState<number | null>(null);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);
  const [isTransferring, setIsTransferring] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const rows = await getSessionsLatest();
      setSessions(rows);
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'IndexedDB에서 녹음 기록을 불러오는 중 오류가 발생했습니다.',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const handleHydrated = () => {
      void loadSessions();
    };
    window.addEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    return () => {
      window.removeEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    };
  }, [loadSessions]);

  useEffect(() => {
    let active = true;
    getSessionsLatest()
      .then((rows) => {
        if (active) {
          setSessions(rows);
        }
      })
      .catch(() => {
        if (active) {
          setStatusBanner({
            type: 'error',
            message: 'IndexedDB에서 녹음 기록을 불러오는 중 오류가 발생했습니다.',
          });
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // 1단계 진척도 요약 통계
  const summary = useMemo(() => {
    const totalCount = sessions.length;
    const passedCount = sessions.filter((s) => s.selfCheckPassed).length;
    const totalDurationSec = sessions.reduce(
      (acc, s) => acc + (s.durationSec || 0),
      0,
    );

    const practicedCoreTopics = new Set<string>();
    const passedCoreTopics = new Set<string>();

    for (const session of sessions) {
      if (CORE_TOPIC_IDS.has(session.topicId)) {
        practicedCoreTopics.add(session.topicId);
        if (session.selfCheckPassed) {
          passedCoreTopics.add(session.topicId);
        }
      }
    }

    const passRate =
      totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      passedCount,
      passRate,
      totalDurationSec,
      completedTopicsCount: practicedCoreTopics.size,
      passedTopicsCount: passedCoreTopics.size,
      totalCoreTopics: SEED_TOPICS.length,
    };
  }, [sessions]);

  const topicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.topicId, (map.get(s.topicId) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (selectedTopicId === 'ALL') return sessions;
    return sessions.filter((s) => s.topicId === selectedTopicId);
  }, [sessions, selectedTopicId]);

  const handleStartEditMemo = (session: PracticeSession) => {
    if (session.id === undefined) return;
    setEditingMemoId(session.id);
    setDraftMemo(session.memo ?? '');
  };

  const handleSaveMemo = async (id: number) => {
    const trimmed = draftMemo.trim();
    setSavingMemoId(id);
    setStatusBanner(null);
    try {
      await updateSession(id, { memo: trimmed });
      setSessions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, memo: trimmed } : item)),
      );
      if (trimmed.length > 0) {
        markDailyReviewCompleted();
      }
      setEditingMemoId(null);
      setDraftMemo('');
    } catch {
      setStatusBanner({
        type: 'error',
        message: '오답 메모를 저장하는 중 오류가 발생했습니다.',
      });
    } finally {
      setSavingMemoId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setStatusBanner(null);
    try {
      await deleteSession(id);
      setSessions((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setStatusBanner({
        type: 'error',
        message: '녹음 기록을 삭제하는 중 오류가 발생했습니다.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = async () => {
    if (isTransferring) return;
    setIsTransferring(true);
    setStatusBanner(null);
    try {
      const count = await exportSessionsToJson();
      setStatusBanner({
        type: 'success',
        message: `학습 메타데이터 ${count}건을 JSON 파일로 내보냈습니다. (오디오 Blob 제외)`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'JSON 내보내기 중 오류가 발생했습니다.',
      });
    } finally {
      setIsTransferring(false);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImportFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // 동일 파일 재선택 허용
    event.target.value = '';
    if (!file) return;

    setIsTransferring(true);
    setStatusBanner(null);
    try {
      const text = await file.text();
      const { importedCount, skippedCount } =
        await importSessionsFromJson(text);
      await loadSessions();
      setStatusBanner({
        type: 'success',
        message: `가져오기 완료: 새 기록 ${importedCount}건 추가${
          skippedCount > 0 ? ` (중복·제외 ${skippedCount}건)` : ''
        }`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'JSON 가져오기 중 오류가 발생했습니다.';
      setStatusBanner({ type: 'error', message });
    } finally {
      setIsTransferring(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 상단 헤더 & JSON Export / Import */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
            <History className="h-3.5 w-3.5" />
            Stage 1 Progress
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            녹음 기록 &amp; 1단계 진척도
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            IndexedDB에 저장된 발화 기록을 다시 듣고, JSON으로 백업하거나 다른 기기로 옮길 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExport}
            disabled={isTransferring || sessions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            JSON 내보내기
          </button>
          <button
            type="button"
            onClick={handleImportClick}
            disabled={isTransferring}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            JSON 가져오기
          </button>
        </div>
      </div>

      {/* 작업 결과 알림 배너 */}
      {statusBanner && (
        <div
          role={statusBanner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{statusBanner.message}</span>
        </div>
      )}

      {/* 1단계 진척도 요약 카드 3종 */}
      <section
        aria-label="1단계 진척도 요약"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>총 녹음 횟수</span>
            <Mic className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {summary.totalCount}
            <span className="ml-1 text-sm font-medium text-slate-500 dark:text-slate-400">
              회
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            누적 발화 {formatDuration(summary.totalDurationSec)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>완료한 서베이 주제</span>
            <Layers className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {summary.completedTopicsCount}
            <span className="ml-1 text-sm font-medium text-slate-500 dark:text-slate-400">
              / {summary.totalCoreTopics} 주제
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Exit Gate 통과 주제 {summary.passedTopicsCount}개
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Exit Gate 달성률</span>
            <Award className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {summary.passRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            45초+구동사 통과 {summary.passedCount} / {summary.totalCount}건
          </p>
        </div>
      </section>

      {/* 주제별 필터링 */}
      <section aria-label="주제별 녹음 필터" className="space-y-3">
        <div
          role="group"
          aria-label="8개 서베이 주제 필터"
          className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          <button
            type="button"
            onClick={() => setSelectedTopicId('ALL')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              selectedTopicId === 'ALL'
                ? 'bg-slate-900 text-white dark:bg-indigo-500 dark:text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            전체 ({sessions.length})
          </button>
          {SEED_TOPICS.map((topic) => {
            const count = topicCounts.get(topic.id) ?? 0;
            const active = selectedTopicId === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopicId(topic.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-indigo-500 dark:text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {topic.nameKo} ({count})
              </button>
            );
          })}
        </div>

        {/* 녹음 리스트 */}
        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            저장된 녹음 기록을 불러오는 중입니다...
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900/60">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <History className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              {selectedTopicId === 'ALL'
                ? '아직 저장된 녹음 기록이 없습니다.'
                : '선택한 주제의 녹음 기록이 없습니다.'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              훈련하기(Practice) 탭에서 45초 이상 말하고 기록을 저장해 보세요.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredSessions.map((session) => {
              const topic = TOPIC_MAP.get(session.topicId);
              const question = QUESTION_MAP.get(session.questionId);
              const sessionId = session.id;
              const isConfirming =
                sessionId !== undefined && confirmDeleteId === sessionId;
              const isDeleting =
                sessionId !== undefined && deletingId === sessionId;

              return (
                <article
                  key={session.id ?? `${session.createdAt}-${session.questionId}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700 sm:p-5"
                >
                  {/* 카드 상단 메타 정보 & 삭제 버튼 */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {topic ? topic.nameKo : session.topicId}
                      </span>
                      {question && (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                          {QUESTION_TYPE_LABELS[question.type]}
                        </span>
                      )}
                      {session.blindListening && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          실전 청취
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          session.selfCheckPassed
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {session.selfCheckPassed ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            Exit Gate 통과
                          </>
                        ) : (
                          '미달성'
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <Clock className="h-3.5 w-3.5" />
                        <span className="font-mono">
                          {formatDuration(session.durationSec)}
                        </span>
                        <span className="mx-0.5 opacity-50">·</span>
                        <span>{formatDateTime(session.createdAt)}</span>
                      </span>

                      {sessionId !== undefined && (
                        <div className="flex items-center gap-1">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDelete(sessionId)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
                              >
                                {isDeleting ? '삭제 중...' : '삭제 확인'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                취소
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sessionId)}
                              aria-label="녹음 기록 삭제"
                              title="삭제"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 질문 영문 텍스트 */}
                  <p className="mt-2.5 text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                    {question ? question.promptEn : session.questionId}
                  </p>

                  {/* 인라인 오디오 플레이어 (Object URL cleanup 전용 컴포넌트) */}
                  <div className="mt-3">
                    <AudioPlayerItem
                      audioBlob={session.audioBlob}
                      onPlay={() => markDailyReviewCompleted()}
                    />
                  </div>

                  {/* 사용한 구동사 뱃지 */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <Sparkles className="h-3 w-3 text-indigo-500" />
                      사용한 구동사:
                    </span>
                    {session.usedPhrasalVerbs.length > 0 ? (
                      session.usedPhrasalVerbs.map((pvId) => {
                        const pv = PHRASAL_VERB_MAP.get(pvId);
                        return (
                          <span
                            key={pvId}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/80"
                          >
                            <span>{pv ? pv.expression : pvId}</span>
                            {pv && (
                              <span className="text-[11px] font-normal opacity-80">
                                ({pv.meaningKo})
                              </span>
                            )}
                          </span>
                        );
                      })
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        체크된 구동사 없음
                      </span>
                    )}
                  </div>

                  {/* STT 스크립트 */}
                  {session.transcript && (
                    <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
                      <span className="mr-1.5 font-bold text-indigo-600 dark:text-indigo-400">
                        STT:
                      </span>
                      {session.transcript}
                    </div>
                  )}

                  {/* 한 줄 오답 메모 (복기 미션 연동 및 인라인 수정) */}
                  <div className="mt-3">
                    {sessionId !== undefined && editingMemoId === sessionId ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveMemo(sessionId);
                        }}
                        className="flex flex-col gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/25 sm:flex-row sm:items-center"
                      >
                        <input
                          type="text"
                          value={draftMemo}
                          onChange={(e) => setDraftMemo(e.target.value)}
                          placeholder="예: went 대신 go라고 말한 부분 3회 재발화 완료"
                          maxLength={140}
                          autoFocus
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="submit"
                            disabled={savingMemoId === sessionId}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            저장
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemoId(null);
                              setDraftMemo('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <X className="h-3.5 w-3.5" />
                            취소
                          </button>
                        </div>
                      </form>
                    ) : session.memo ? (
                      <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
                        <div className="flex items-start gap-2">
                          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>{session.memo}</span>
                        </div>
                        {sessionId !== undefined && (
                          <button
                            type="button"
                            onClick={() => handleStartEditMemo(session)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
                          >
                            <Pencil className="h-3 w-3" />
                            수정
                          </button>
                        )}
                      </div>
                    ) : (
                      sessionId !== undefined && (
                        <button
                          type="button"
                          onClick={() => handleStartEditMemo(session)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-medium text-slate-500 transition hover:border-indigo-400 hover:bg-indigo-50/40 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          시제·교정 1줄 오답 메모 추가하기
                        </button>
                      )
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
