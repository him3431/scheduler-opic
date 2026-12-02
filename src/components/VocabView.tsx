import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
  Tag,
} from 'lucide-react';
import { SEED_PHRASAL_VERBS, SEED_TOPICS } from '../data';
import type { TopicGroup } from '../types/opic';
import {
  DAILY_WARMUP_TARGET_ITEMS,
  loadDailyMissionProgress,
  recordDailyWarmupVocab,
} from '../utils/dailyMissionProgress';

const TOPIC_GROUP_LABELS: Record<'ALL' | TopicGroup, string> = {
  ALL: '전체 (8)',
  OUTDOOR_ACTIVE: '야외·활동 (4)',
  CULTURE_MEDIA: '문화·미디어 (2)',
  RELAX_SPACE: '휴식·공간 (2)',
};

const TOPIC_GROUP_BADGE: Record<TopicGroup, string> = {
  OUTDOOR_ACTIVE:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  CULTURE_MEDIA:
    'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  RELAX_SPACE:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
};

const TOPIC_GROUP_SHORT: Record<TopicGroup, string> = {
  OUTDOOR_ACTIVE: '야외·활동',
  CULTURE_MEDIA: '문화·미디어',
  RELAX_SPACE: '휴식·공간',
};

export function VocabView() {
  const [revealedPvIds, setRevealedPvIds] = useState<Set<string>>(() => {
    const progress = loadDailyMissionProgress();
    return new Set(
      progress.warmupVocabItems
        .filter((k) => k.startsWith('pv:'))
        .map((k) => k.slice(3)),
    );
  });
  const [revealedVocabKeys, setRevealedVocabKeys] = useState<Set<string>>(
    () => {
      const progress = loadDailyMissionProgress();
      return new Set(
        progress.warmupVocabItems
          .filter((k) => k.startsWith('vocab:'))
          .map((k) => k.slice(6)),
      );
    },
  );
  const [todayWarmupCount, setTodayWarmupCount] = useState<number>(
    () => loadDailyMissionProgress().warmupVocabItems.length,
  );
  const [selectedGroup, setSelectedGroup] = useState<'ALL' | TopicGroup>('ALL');

  const filteredTopics = useMemo(() => {
    if (selectedGroup === 'ALL') return SEED_TOPICS;
    return SEED_TOPICS.filter((topic) => topic.group === selectedGroup);
  }, [selectedGroup]);

  const allPvRevealed = revealedPvIds.size === SEED_PHRASAL_VERBS.length;

  const allFilteredVocabKeys = useMemo(() => {
    const keys: string[] = [];
    for (const topic of filteredTopics) {
      topic.keyVocab.forEach((_, idx) => {
        keys.push(`${topic.id}:${idx}`);
      });
    }
    return keys;
  }, [filteredTopics]);

  const allVocabRevealed =
    allFilteredVocabKeys.length > 0 &&
    allFilteredVocabKeys.every((key) => revealedVocabKeys.has(key));

  const togglePhrasalVerb = (id: string) => {
    const willReveal = !revealedPvIds.has(id);
    setRevealedPvIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    if (willReveal) {
      const updated = recordDailyWarmupVocab([`pv:${id}`]);
      setTodayWarmupCount(updated.warmupVocabItems.length);
    }
  };

  const toggleAllPhrasalVerbs = () => {
    if (allPvRevealed) {
      setRevealedPvIds(new Set());
    } else {
      const ids = SEED_PHRASAL_VERBS.map((pv) => pv.id);
      setRevealedPvIds(new Set(ids));
      const updated = recordDailyWarmupVocab(ids.map((id) => `pv:${id}`));
      setTodayWarmupCount(updated.warmupVocabItems.length);
    }
  };

  const toggleVocabItem = (key: string) => {
    const willReveal = !revealedVocabKeys.has(key);
    setRevealedVocabKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
    if (willReveal) {
      const updated = recordDailyWarmupVocab([`vocab:${key}`]);
      setTodayWarmupCount(updated.warmupVocabItems.length);
    }
  };

  const toggleAllVocab = () => {
    setRevealedVocabKeys((prev) => {
      const next = new Set(prev);
      if (allVocabRevealed) {
        for (const key of allFilteredVocabKeys) {
          next.delete(key);
        }
      } else {
        for (const key of allFilteredVocabKeys) {
          next.add(key);
        }
      }
      return next;
    });
    if (!allVocabRevealed && allFilteredVocabKeys.length > 0) {
      const updated = recordDailyWarmupVocab(
        allFilteredVocabKeys.map((key) => `vocab:${key}`),
      );
      setTodayWarmupCount(updated.warmupVocabItems.length);
    }
  };

  return (
    <div className="space-y-10">
      {/* Section 1: 만능 구동사 10개 */}
      <section aria-labelledby="phrasal-verbs-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                Active Recall
              </div>
              {todayWarmupCount >= DAILY_WARMUP_TARGET_ITEMS ? (
                <div className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  오늘 예열 완료 ({todayWarmupCount}개 확인)
                </div>
              ) : todayWarmupCount > 0 ? (
                <div className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  오늘 예열 {todayWarmupCount}/{DAILY_WARMUP_TARGET_ITEMS} 확인
                </div>
              ) : null}
            </div>
            <h2
              id="phrasal-verbs-heading"
              className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
            >
              만능 구동사 10개
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              표현과 뉘앙스를 보고 먼저 입으로 문장을 만들어 본 뒤, 예문을 눌러 확인하세요.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleAllPhrasalVerbs}
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:self-auto"
          >
            {allPvRevealed ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                전체 예문 가리기
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                전체 예문 보기
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {SEED_PHRASAL_VERBS.map((pv, index) => {
            const isRevealed = revealedPvIds.has(pv.id);

            return (
              <article
                key={pv.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-indigo-700/70"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        #{String(index + 1).padStart(2, '0')}
                      </span>
                      <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                        {pv.expression}
                      </h3>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {pv.meaningKo}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {pv.nuanceNote}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {pv.sttMatchPatterns.map((pattern) => (
                      <span
                        key={pattern}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400"
                      >
                        {pattern}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => togglePhrasalVerb(pv.id)}
                    aria-expanded={isRevealed}
                    className={`w-full rounded-xl border px-3.5 py-3 text-left transition ${
                      isRevealed
                        ? 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-900/70 dark:bg-indigo-950/30'
                        : 'border-dashed border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-medium">
                      <span
                        className={
                          isRevealed
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {isRevealed ? '예문 숨기기' : '클릭하여 예문 확인 (Active Recall)'}
                      </span>
                      {isRevealed ? (
                        <EyeOff className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      )}
                    </div>

                    {isRevealed ? (
                      <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                        “{pv.exampleEn}”
                      </p>
                    ) : (
                      <p className="mt-1.5 select-none text-xs text-slate-400 dark:text-slate-500">
                        먼저 이 구동사를 넣어 영어로 한 문장 말해 보세요.
                      </p>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: 8개 서베이 주제별 필수 어휘 */}
      <section aria-labelledby="topic-vocab-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <BookOpen className="h-3.5 w-3.5" />
              8개 서베이 시너지 어휘
            </div>
            <h2
              id="topic-vocab-heading"
              className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
            >
              주제별 필수 어휘
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              한글 뜻을 보고 영어 표현을 떠올린 뒤, 각 항목을 눌러 정답을 확인하세요.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleAllVocab}
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:self-auto"
          >
            {allVocabRevealed ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                전체 영어 가리기
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                전체 영어 보기
              </>
            )}
          </button>
        </div>

        {/* 주제 그룹 필터 */}
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="서베이 주제 그룹 필터"
        >
          {(Object.keys(TOPIC_GROUP_LABELS) as Array<'ALL' | TopicGroup>).map(
            (groupKey) => {
              const active = selectedGroup === groupKey;
              return (
                <button
                  key={groupKey}
                  type="button"
                  onClick={() => setSelectedGroup(groupKey)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-indigo-500 dark:text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {TOPIC_GROUP_LABELS[groupKey]}
                </button>
              );
            },
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredTopics.map((topic) => (
            <article
              key={topic.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {topic.nameKo}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {topic.nameEn}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${TOPIC_GROUP_BADGE[topic.group]}`}
                >
                  <Tag className="h-3 w-3" />
                  {TOPIC_GROUP_SHORT[topic.group]}
                </span>
              </div>

              <ul className="mt-4 space-y-2">
                {topic.keyVocab.map((item, idx) => {
                  const key = `${topic.id}:${idx}`;
                  const isRevealed = revealedVocabKeys.has(key);

                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => toggleVocabItem(key)}
                        aria-expanded={isRevealed}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                          isRevealed
                            ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                            : 'border-slate-200 bg-slate-50/80 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
                        }`}
                      >
                        <span className="text-slate-700 dark:text-slate-300">
                          {item.meaningKo}
                        </span>
                        {isRevealed ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            {item.word}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500">
                            <Eye className="h-3.5 w-3.5" />
                            확인
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
