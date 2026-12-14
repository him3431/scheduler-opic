import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SEED_TOPICS } from '../../data';
import {
  deleteParaphraseChunk,
  getParaphraseChunksLatest,
  incrementParaphraseChunkReview,
} from '../../db/paraphraseRepository';
import type { SurveyCategoryId } from '../../types/opic';
import type { ParaphraseChunk, ParaphraseStrategy } from '../../types/paraphrase';

export interface ChunkVaultProps {
  refreshSignal?: number;
  onGoToDrill?: () => void;
  onCountChange?: (count: number) => void;
}

const TOPIC_BY_ID = new Map(SEED_TOPICS.map((t) => [t.id, t]));

const STRATEGY_LABEL: Record<ParaphraseStrategy, string> = {
  emotion_reason: '감정 + 이유',
  action_scene: '행동 묘사',
};

const SOURCE_LABEL: Record<'drill_30s' | 'repeat_4x', string> = {
  drill_30s: '30초 드릴',
  repeat_4x: '4회 반복',
};

function formatDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}.${mm}.${dd}`;
}

export function ChunkVault({
  refreshSignal = 0,
  onGoToDrill,
  onCountChange,
}: ChunkVaultProps) {
  const [chunks, setChunks] = useState<ParaphraseChunk[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [topicFilter, setTopicFilter] = useState<'ALL' | SurveyCategoryId>(
    'ALL',
  );
  const [strategyFilter, setStrategyFilter] = useState<
    'ALL' | ParaphraseStrategy
  >('ALL');
  const [keyword, setKeyword] = useState('');

  const loadChunks = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await getParaphraseChunksLatest();
      setChunks(list);
      onCountChange?.(list.length);
    } finally {
      setIsLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void loadChunks();
  }, [loadChunks, refreshSignal]);

  const filteredChunks = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return chunks.filter((item) => {
      if (topicFilter !== 'ALL' && item.topicId !== topicFilter) return false;
      if (strategyFilter !== 'ALL' && item.strategy !== strategyFilter)
        return false;
      if (q) {
        const matchKo = item.koreanExpression.toLowerCase().includes(q);
        const matchEn = item.englishParaphrase.toLowerCase().includes(q);
        if (!matchKo && !matchEn) return false;
      }
      return true;
    });
  }, [chunks, topicFilter, strategyFilter, keyword]);

  const handleReview = async (id: number) => {
    const updated = await incrementParaphraseChunkReview(id);
    if (!updated) return;
    setChunks((prev) => prev.map((c) => (c.id === id ? updated : c)));
  };

  const handleDelete = async (id: number) => {
    await deleteParaphraseChunk(id);
    setChunks((prev) => {
      const next = prev.filter((c) => c.id !== id);
      onCountChange?.(next.length);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      {/* 검색 & 필터 바 */}
      <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="한국어 표현 또는 영어 풀이 검색..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="주제 필터"
            value={topicFilter}
            onChange={(e) =>
              setTopicFilter(e.target.value as 'ALL' | SurveyCategoryId)
            }
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="ALL">전체 주제</option>
            {SEED_TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nameKo}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
            {(
              [
                ['ALL', '전체 전략'],
                ['emotion_reason', '감정+이유'],
                ['action_scene', '행동 묘사'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStrategyFilter(val)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  strategyFilter === val
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="ml-auto text-xs font-semibold text-slate-500 dark:text-slate-400">
            {filteredChunks.length} / {chunks.length}개
          </span>
        </div>
      </section>

      {/* 목록 */}
      {isLoading ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          저장된 표현을 불러오는 중...
        </div>
      ) : filteredChunks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <BookMarked className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">
            {chunks.length === 0
              ? '아직 저장된 우회 표현이 없습니다'
              : '검색 조건에 맞는 표현이 없습니다'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            30초 우회 드릴이나 4회 반복 재포장 단계에서 나만의 영어식 풀이를
            저장해 보세요.
          </p>
          {chunks.length === 0 && onGoToDrill && (
            <button
              type="button"
              onClick={onGoToDrill}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              30초 드릴 시작하기
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredChunks.map((chunk) => (
            <li
              key={chunk.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-800/80"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {chunk.topicId && (
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                      {TOPIC_BY_ID.get(chunk.topicId)?.nameKo ?? chunk.topicId}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      chunk.strategy === 'emotion_reason'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                    }`}
                  >
                    {STRATEGY_LABEL[chunk.strategy]}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {SOURCE_LABEL[chunk.sourceMode]}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatDate(chunk.createdAt)}
                </span>
              </div>

              <div className="mt-2.5">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {chunk.koreanExpression}
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                  {chunk.englishParaphrase}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    복습 {chunk.reviewCount}회
                  </span>
                  {chunk.lastReviewedAt && (
                    <span>· 최근 {formatDate(chunk.lastReviewedAt)}</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {chunk.id !== undefined && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleReview(chunk.id!)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        +1 복습
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(chunk.id!)}
                        aria-label="표현 삭제"
                        className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
