import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  List,
  RotateCcw,
  RotateCw,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Volume2,
} from 'lucide-react';
import { CORE_SENTENCE_PATTERNS_100, CORE_WORDS_1000 } from '../data';
import type {
  CoreWord,
  CoreWordCategory,
  SentencePattern,
  SentencePatternCategory,
} from '../types/opic';
import { recordDailyWarmupPattern } from '../utils/dailyMissionProgress';
import {
  STORAGE_HYDRATED_EVENT,
  mirrorLocalKeyToIndexedDb,
} from '../utils/persistenceGuard';

type SubTab = 'words' | 'patterns';
type StudyMode = 'list' | 'flashcard';
type RecallMaskMode = 'show_all' | 'hide_en' | 'hide_ko';
type MemorizedFilter = 'all' | 'unmemorized' | 'memorized';

const MEMORIZED_WORDS_KEY = 'opic-al-trainer-memorized-words-v1';
const MEMORIZED_PATTERNS_KEY = 'opic-al-trainer-memorized-patterns-v1';
const WORDS_PER_PAGE = 50;

const WORD_CATEGORY_LABELS: Record<'ALL' | CoreWordCategory, string> = {
  ALL: '전체 (1000)',
  DAILY_ROUTINE: '일상·루틴',
  FEELING_DESC: '감정·묘사',
  PLACE_TRAVEL: '장소·여행',
  LEISURE_MEDIA: '여가·미디어',
  PEOPLE_WORK: '사람·직장',
  FOOD_CAFE: '음식·카페',
  HEALTH_EXERCISE: '건강·운동',
  PAST_EVENT: '과거·사건',
  OPINION_COMPARE: '의견·비교',
  CONNECTOR_ACTION: '동작·연결어',
};

const PATTERN_CATEGORY_LABELS: Record<'ALL' | SentencePatternCategory, string> =
  {
    ALL: '전체 (100)',
    OPINION: '의견·취향',
    DESCRIPTION: '장소·묘사',
    ROUTINE: '습관·루틴',
    PAST_STORY: '과거 경험',
    FEELING_REASON: '감정·이유',
    COMPARISON: '비교·트렌드',
    ROLEPLAY: '롤플레이',
  };

function loadIdSet(storageKey: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // 손상된 로컬 스토리지 데이터는 무시
  }
  return new Set();
}

function saveIdSet(storageKey: string, ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(Array.from(ids));
  try {
    window.localStorage.setItem(storageKey, serialized);
  } catch {
    // 저장 공간 제한 시 조용히 무시
  }
  void mirrorLocalKeyToIndexedDb(storageKey, serialized);
}

function speakEnglish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  } catch {
    // 브라우저 TTS 미지원 시 무시
  }
}

export interface FoundationsViewProps {
  initialSubTab?: SubTab;
}

export function FoundationsView({ initialSubTab = 'words' }: FoundationsViewProps) {
  const [subTab, setSubTab] = useState<SubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [studyMode, setStudyMode] = useState<StudyMode>('list');
  const [maskMode, setMaskMode] = useState<RecallMaskMode>('show_all');

  // 단어 필터 상태
  const [wordCategory, setWordCategory] = useState<'ALL' | CoreWordCategory>(
    'ALL',
  );
  const [wordSearch, setWordSearch] = useState<string>('');
  const [wordMemorizedFilter, setWordMemorizedFilter] =
    useState<MemorizedFilter>('all');
  const [wordPage, setWordPage] = useState<number>(1);
  const [revealedWordIds, setRevealedWordIds] = useState<Set<string>>(
    () => new Set(),
  );

  // 문장 구조 필터 상태
  const [patternCategory, setPatternCategory] = useState<
    'ALL' | SentencePatternCategory
  >('ALL');
  const [patternSearch, setPatternSearch] = useState<string>('');
  const [onlyOpicRecommended, setOnlyOpicRecommended] =
    useState<boolean>(false);
  const [patternMemorizedFilter, setPatternMemorizedFilter] =
    useState<MemorizedFilter>('all');
  const [revealedPatternIds, setRevealedPatternIds] = useState<Set<string>>(
    () => new Set(),
  );

  // 암기 완료 상태 (localStorage 영속)
  const [memorizedWordIds, setMemorizedWordIds] = useState<Set<string>>(() =>
    loadIdSet(MEMORIZED_WORDS_KEY),
  );
  const [memorizedPatternIds, setMemorizedPatternIds] = useState<Set<string>>(
    () => loadIdSet(MEMORIZED_PATTERNS_KEY),
  );
  const wordsDirtyRef = useRef(false);
  const patternsDirtyRef = useRef(false);

  useEffect(() => {
    const handleHydrated = () => {
      setMemorizedWordIds(loadIdSet(MEMORIZED_WORDS_KEY));
      setMemorizedPatternIds(loadIdSet(MEMORIZED_PATTERNS_KEY));
    };
    window.addEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    return () => {
      window.removeEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    };
  }, []);

  // 플래시카드 상태
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [isCardFlipped, setIsCardFlipped] = useState<boolean>(false);
  const [shuffledOrder, setShuffledOrder] = useState<number[] | null>(null);

  const isTtsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!wordsDirtyRef.current) return;
    wordsDirtyRef.current = false;
    saveIdSet(MEMORIZED_WORDS_KEY, memorizedWordIds);
  }, [memorizedWordIds]);

  useEffect(() => {
    if (!patternsDirtyRef.current) return;
    patternsDirtyRef.current = false;
    saveIdSet(MEMORIZED_PATTERNS_KEY, memorizedPatternIds);
  }, [memorizedPatternIds]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleMemorizedWord = useCallback((id: string) => {
    wordsDirtyRef.current = true;
    setMemorizedWordIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        recordDailyWarmupPattern([`word:${id}`]);
      }
      return next;
    });
  }, []);

  const toggleMemorizedPattern = useCallback((id: string) => {
    patternsDirtyRef.current = true;
    setMemorizedPatternIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        recordDailyWarmupPattern([`pattern:${id}`]);
      }
      return next;
    });
  }, []);

  const toggleRevealWord = (id: string) => {
    const willReveal = !revealedWordIds.has(id);
    setRevealedWordIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (willReveal) {
      recordDailyWarmupPattern([`word:${id}`]);
    }
  };

  const toggleRevealPattern = (id: string) => {
    const willReveal = !revealedPatternIds.has(id);
    setRevealedPatternIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (willReveal) {
      recordDailyWarmupPattern([`pattern:${id}`]);
    }
  };

  // 필터된 단어 목록
  const filteredWords = useMemo<readonly CoreWord[]>(() => {
    const q = wordSearch.trim().toLowerCase();
    return CORE_WORDS_1000.filter((item) => {
      if (wordCategory !== 'ALL' && item.category !== wordCategory) {
        return false;
      }
      const isMemorized = memorizedWordIds.has(item.id);
      if (wordMemorizedFilter === 'unmemorized' && isMemorized) {
        return false;
      }
      if (wordMemorizedFilter === 'memorized' && !isMemorized) {
        return false;
      }
      if (q) {
        return (
          item.word.toLowerCase().includes(q) ||
          item.meaningKo.toLowerCase().includes(q) ||
          item.exampleEn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [wordCategory, wordSearch, wordMemorizedFilter, memorizedWordIds]);

  // 필터된 문장 구조 목록
  const filteredPatterns = useMemo<readonly SentencePattern[]>(() => {
    const q = patternSearch.trim().toLowerCase();
    return CORE_SENTENCE_PATTERNS_100.filter((item) => {
      if (patternCategory !== 'ALL' && item.category !== patternCategory) {
        return false;
      }
      if (onlyOpicRecommended && !item.opicRecommended) {
        return false;
      }
      const isMemorized = memorizedPatternIds.has(item.id);
      if (patternMemorizedFilter === 'unmemorized' && isMemorized) {
        return false;
      }
      if (patternMemorizedFilter === 'memorized' && !isMemorized) {
        return false;
      }
      if (q) {
        return (
          item.pattern.toLowerCase().includes(q) ||
          item.meaningKo.toLowerCase().includes(q) ||
          item.opicUseCaseKo.toLowerCase().includes(q) ||
          item.exampleEn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    patternCategory,
    patternSearch,
    onlyOpicRecommended,
    patternMemorizedFilter,
    memorizedPatternIds,
  ]);

  // 단어 페이지네이션
  const totalWordPages = Math.max(
    1,
    Math.ceil(filteredWords.length / WORDS_PER_PAGE),
  );
  const safeWordPage = Math.min(wordPage, totalWordPages);
  const pagedWords = useMemo(() => {
    const start = (safeWordPage - 1) * WORDS_PER_PAGE;
    return filteredWords.slice(start, start + WORDS_PER_PAGE);
  }, [filteredWords, safeWordPage]);

  // 필터 변경 시 페이지 & 플래시카드 인덱스 리셋
  useEffect(() => {
    setWordPage(1);
    setCardIndex(0);
    setIsCardFlipped(false);
    setShuffledOrder(null);
  }, [
    subTab,
    wordCategory,
    wordSearch,
    wordMemorizedFilter,
    patternCategory,
    patternSearch,
    onlyOpicRecommended,
    patternMemorizedFilter,
  ]);

  const activeDeckLength =
    subTab === 'words' ? filteredWords.length : filteredPatterns.length;

  const resolvedDeckIndex = useMemo(() => {
    if (activeDeckLength === 0) return 0;
    const bounded = cardIndex % activeDeckLength;
    if (shuffledOrder && shuffledOrder.length === activeDeckLength) {
      return shuffledOrder[bounded] ?? 0;
    }
    return bounded;
  }, [activeDeckLength, cardIndex, shuffledOrder]);

  const handleShuffleDeck = () => {
    if (activeDeckLength <= 1) return;
    const indices = Array.from({ length: activeDeckLength }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    setShuffledOrder(indices);
    setCardIndex(0);
    setIsCardFlipped(false);
  };

  const handleNextCard = () => {
    if (activeDeckLength === 0) return;
    setIsCardFlipped(false);
    setCardIndex((prev) => (prev + 1) % activeDeckLength);
  };

  const handlePrevCard = () => {
    if (activeDeckLength === 0) return;
    setIsCardFlipped(false);
    setCardIndex((prev) => (prev - 1 + activeDeckLength) % activeDeckLength);
  };

  const wordProgressPercent = Math.round(
    (memorizedWordIds.size / CORE_WORDS_1000.length) * 100,
  );
  const patternProgressPercent = Math.round(
    (memorizedPatternIds.size / CORE_SENTENCE_PATTERNS_100.length) * 100,
  );
  const opicRecommendedCount = useMemo(
    () => CORE_SENTENCE_PATTERNS_100.filter((p) => p.opicRecommended).length,
    [],
  );

  const currentFlashWord =
    subTab === 'words' ? filteredWords[resolvedDeckIndex] : undefined;
  const currentFlashPattern =
    subTab === 'patterns' ? filteredPatterns[resolvedDeckIndex] : undefined;

  return (
    <div className="space-y-6 pb-12">
      {/* 상단 헤더 & 진척도 카드 2종 */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
              <GraduationCap className="h-3.5 w-3.5" />
              Core Foundations
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              OPIc 필수 단어 1,000 &amp; 미국인 기본 문장 구조 100
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              실전 발화에 바로 쓰는 핵심 어휘와 원어민 문장 뼈대를 가리기·플래시카드·발음 듣기로 익히세요.
            </p>
          </div>

          {/* 리스트 / 플래시카드 모드 전환 */}
          <div
            role="group"
            aria-label="학습 모드 전환"
            className="inline-flex self-start rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setStudyMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                studyMode === 'list'
                  ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              리스트 암기
            </button>
            <button
              type="button"
              onClick={() => {
                setStudyMode('flashcard');
                setIsCardFlipped(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                studyMode === 'flashcard'
                  ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              플래시카드
            </button>
          </div>
        </div>

        {/* 서브 탭 겸 진척도 카드 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setSubTab('words')}
            className={`rounded-2xl border p-4 text-left transition ${
              subTab === 'words'
                ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300 dark:border-indigo-700 dark:bg-indigo-950/35 dark:ring-indigo-800'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <BookMarked className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                OPIc 필수 단어 1,000
              </span>
              <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {memorizedWordIds.size} / {CORE_WORDS_1000.length} ({wordProgressPercent}%)
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-500"
                style={{ width: `${wordProgressPercent}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('patterns')}
            className={`rounded-2xl border p-4 text-left transition ${
              subTab === 'patterns'
                ? 'border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-300 dark:border-emerald-700 dark:bg-emerald-950/35 dark:ring-emerald-800'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                미국인 기본 문장 구조 100
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {memorizedPatternIds.size} / {CORE_SENTENCE_PATTERNS_100.length} (
                {patternProgressPercent}%)
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-500"
                style={{ width: `${patternProgressPercent}%` }}
              />
            </div>
          </button>
        </div>
      </div>

      {/* 필터 & 검색 컨트롤 바 */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {/* 검색창 */}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={subTab === 'words' ? wordSearch : patternSearch}
              onChange={(e) =>
                subTab === 'words'
                  ? setWordSearch(e.target.value)
                  : setPatternSearch(e.target.value)
              }
              placeholder={
                subTab === 'words'
                  ? '단어, 뜻, 예문 검색 (예: commute, 아늑한)...'
                  : '문장 구조, 뜻, OPIc 활용처 검색 (예: ended up, 결론)...'
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {/* 옵션 토글들 */}
          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'patterns' && (
              <button
                type="button"
                onClick={() => setOnlyOpicRecommended((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  onlyOpicRecommended
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Star className="h-3.5 w-3.5 fill-current" />
                OPIc 핵심 추천 ({opicRecommendedCount})
              </button>
            )}

            <div
              role="group"
              aria-label="암기 상태 필터"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
            >
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'unmemorized', label: '미암기' },
                  { id: 'memorized', label: '암기 완료' },
                ] as const
              ).map((opt) => {
                const active =
                  (subTab === 'words'
                    ? wordMemorizedFilter
                    : patternMemorizedFilter) === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      subTab === 'words'
                        ? setWordMemorizedFilter(opt.id)
                        : setPatternMemorizedFilter(opt.id)
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {studyMode === 'list' && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                {(
                  [
                    { id: 'show_all', label: '모두 보기' },
                    { id: 'hide_en', label: '영어 가리기' },
                    { id: 'hide_ko', label: '뜻 가리기' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMaskMode(opt.id);
                      setRevealedWordIds(new Set());
                      setRevealedPatternIds(new Set());
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      maskMode === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 카테고리 칩 */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {subTab === 'words'
            ? (
                Object.keys(WORD_CATEGORY_LABELS) as Array<
                  'ALL' | CoreWordCategory
                >
              ).map((cat) => {
                const active = wordCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setWordCategory(cat)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-indigo-500 dark:text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {WORD_CATEGORY_LABELS[cat]}
                  </button>
                );
              })
            : (
                Object.keys(PATTERN_CATEGORY_LABELS) as Array<
                  'ALL' | SentencePatternCategory
                >
              ).map((cat) => {
                const active = patternCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPatternCategory(cat)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-emerald-600 dark:text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {PATTERN_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
        </div>
      </section>

      {/* 플래시카드 모드 */}
      {studyMode === 'flashcard' ? (
        <section className="mx-auto max-w-2xl space-y-4">
          {activeDeckLength === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              현재 필터 조건에 해당하는 항목이 없습니다.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>
                  카드 {(cardIndex % activeDeckLength) + 1} / {activeDeckLength}
                </span>
                <button
                  type="button"
                  onClick={handleShuffleDeck}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  순서 섞기
                </button>
              </div>

              {/* 단어 플래시카드 */}
              {subTab === 'words' && currentFlashWord && (
                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-8">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                        {WORD_CATEGORY_LABELS[currentFlashWord.category]}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {currentFlashWord.pos}
                      </span>
                    </div>
                    {memorizedWordIds.has(currentFlashWord.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          toggleMemorizedWord(currentFlashWord.id);
                          if (wordMemorizedFilter === 'memorized') {
                            setIsCardFlipped(false);
                          }
                        }}
                        title="클릭하여 암기 해제"
                        className="group inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 transition hover:bg-rose-100 hover:text-rose-700 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-rose-950/70 dark:hover:text-rose-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 group-hover:hidden" />
                        <RotateCcw className="hidden h-3.5 w-3.5 group-hover:inline-block" />
                        <span className="group-hover:hidden">암기 완료</span>
                        <span className="hidden group-hover:inline">암기 해제</span>
                      </button>
                    )}
                  </div>

                  <div className="my-8 text-center">
                    <p className="text-xs font-medium text-slate-400 dark:text-slate-500">
                      한글 뜻을 보고 영어 단어를 소리 내어 떠올려 보세요
                    </p>
                    <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                      {currentFlashWord.meaningKo}
                    </p>

                    {isCardFlipped ? (
                      <div className="mt-6 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 dark:border-indigo-900/70 dark:bg-indigo-950/35">
                        <div className="flex items-center justify-center gap-2.5">
                          <span className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-300 sm:text-3xl">
                            {currentFlashWord.word}
                          </span>
                          {isTtsSupported && (
                            <button
                              type="button"
                              onClick={() => speakEnglish(currentFlashWord.word)}
                              aria-label="단어 발음 듣기"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-indigo-600 shadow-2xs hover:bg-indigo-100 dark:bg-slate-900 dark:text-indigo-300"
                            >
                              <Volume2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                          “{currentFlashWord.exampleEn}”
                        </p>
                        {isTtsSupported && (
                          <button
                            type="button"
                            onClick={() =>
                              speakEnglish(currentFlashWord.exampleEn)
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            예문 발음 듣기
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCardFlipped(true);
                          recordDailyWarmupPattern([`word:${currentFlashWord.id}`]);
                        }}
                        className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-500"
                      >
                        <RotateCw className="h-4 w-4" />
                        정답 확인하기
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handlePrevCard}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      이전
                    </button>

                    <div className="flex items-center gap-2">
                      {memorizedWordIds.has(currentFlashWord.id) ? (
                        <button
                          type="button"
                          onClick={() => {
                            toggleMemorizedWord(currentFlashWord.id);
                            if (wordMemorizedFilter === 'memorized') {
                              setIsCardFlipped(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          <RotateCcw className="h-4 w-4" />
                          암기 해제
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            toggleMemorizedWord(currentFlashWord.id);
                            if (wordMemorizedFilter === 'unmemorized') {
                              setIsCardFlipped(false);
                            } else {
                              handleNextCard();
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          <Check className="h-4 w-4" />
                          외웠어요 · 다음
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        다음
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 문장 구조 플래시카드 */}
              {subTab === 'patterns' && currentFlashPattern && (
                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {PATTERN_CATEGORY_LABELS[currentFlashPattern.category]}
                      </span>
                      {currentFlashPattern.opicRecommended && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          <Star className="h-3 w-3 fill-current" />
                          OPIc 추천
                        </span>
                      )}
                    </div>
                    {memorizedPatternIds.has(currentFlashPattern.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          toggleMemorizedPattern(currentFlashPattern.id);
                          if (patternMemorizedFilter === 'memorized') {
                            setIsCardFlipped(false);
                          }
                        }}
                        title="클릭하여 암기 해제"
                        className="group inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 transition hover:bg-rose-100 hover:text-rose-700 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-rose-950/70 dark:hover:text-rose-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 group-hover:hidden" />
                        <RotateCcw className="hidden h-3.5 w-3.5 group-hover:inline-block" />
                        <span className="group-hover:hidden">암기 완료</span>
                        <span className="hidden group-hover:inline">암기 해제</span>
                      </button>
                    )}
                  </div>

                  <div className="my-7 text-center">
                    <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {currentFlashPattern.opicUseCaseKo}
                    </p>
                    <p className="mt-3 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                      {currentFlashPattern.meaningKo}
                    </p>

                    {isCardFlipped ? (
                      <div className="mt-6 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/70 dark:bg-emerald-950/35">
                        <p className="text-lg font-extrabold text-emerald-800 dark:text-emerald-200 sm:text-xl">
                          {currentFlashPattern.pattern}
                        </p>
                        <div className="border-t border-emerald-200/70 pt-3 dark:border-emerald-900/60">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            “{currentFlashPattern.exampleEn}”
                          </p>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                            {currentFlashPattern.exampleKo}
                          </p>
                          {isTtsSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                speakEnglish(currentFlashPattern.exampleEn)
                              }
                              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              예문 발음 듣기
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCardFlipped(true);
                          recordDailyWarmupPattern([
                            `pattern:${currentFlashPattern.id}`,
                          ]);
                        }}
                        className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-500"
                      >
                        <RotateCw className="h-4 w-4" />
                        문장 구조 확인하기
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handlePrevCard}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      이전
                    </button>

                    <div className="flex items-center gap-2">
                      {memorizedPatternIds.has(currentFlashPattern.id) ? (
                        <button
                          type="button"
                          onClick={() => {
                            toggleMemorizedPattern(currentFlashPattern.id);
                            if (patternMemorizedFilter === 'memorized') {
                              setIsCardFlipped(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          <RotateCcw className="h-4 w-4" />
                          암기 해제
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            toggleMemorizedPattern(currentFlashPattern.id);
                            if (patternMemorizedFilter === 'unmemorized') {
                              setIsCardFlipped(false);
                            } else {
                              handleNextCard();
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          <Check className="h-4 w-4" />
                          외웠어요 · 다음
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        다음
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      ) : subTab === 'words' ? (
        /* 리스트 모드: OPIc 필수 단어 1,000 */
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              검색 결과{' '}
              <strong className="text-slate-900 dark:text-white">
                {filteredWords.length}
              </strong>
              개 (페이지 {safeWordPage} / {totalWordPages})
            </span>

            {totalWordPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeWordPage <= 1}
                  onClick={() => setWordPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  이전
                </button>
                <button
                  type="button"
                  disabled={safeWordPage >= totalWordPages}
                  onClick={() =>
                    setWordPage((p) => Math.min(totalWordPages, p + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  다음
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {pagedWords.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              조건에 맞는 단어가 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {pagedWords.map((item) => {
                const isMemorized = memorizedWordIds.has(item.id);
                const isRevealed = revealedWordIds.has(item.id);
                const hideEn = maskMode === 'hide_en' && !isRevealed;
                const hideKo = maskMode === 'hide_ko' && !isRevealed;

                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border p-4 shadow-2xs transition ${
                      isMemorized
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            {item.id.replace('cw_', '#')}
                          </span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {item.pos}
                          </span>
                          <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {WORD_CATEGORY_LABELS[item.category]}
                          </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                          {hideEn ? (
                            <button
                              type="button"
                              onClick={() => toggleRevealWord(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/60 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              영어 확인
                            </button>
                          ) : (
                            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                              {item.word}
                            </h3>
                          )}

                          {hideKo ? (
                            <button
                              type="button"
                              onClick={() => toggleRevealWord(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400"
                            >
                              <Eye className="h-3 w-3" />
                              뜻 확인
                            </button>
                          ) : (
                            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                              {item.meaningKo}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isTtsSupported && (
                          <button
                            type="button"
                            onClick={() => speakEnglish(item.word)}
                            aria-label={`${item.word} 발음 듣기`}
                            title="발음 듣기"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-indigo-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleMemorizedWord(item.id)}
                          aria-pressed={isMemorized}
                          aria-label={isMemorized ? `${item.word} 암기 해제` : `${item.word} 암기 완료 체크`}
                          title={isMemorized ? '클릭하여 암기 해제' : '암기 완료 체크'}
                          className={`group inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                            isMemorized
                              ? 'border-emerald-500 bg-emerald-600 text-white hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {isMemorized ? (
                            <>
                              <Check className="h-3.5 w-3.5 group-hover:hidden" />
                              <RotateCcw className="hidden h-3.5 w-3.5 group-hover:inline-block" />
                              <span className="group-hover:hidden">완료</span>
                              <span className="hidden group-hover:inline">해제</span>
                            </>
                          ) : (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>암기</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {!hideEn && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
                        <span className="leading-relaxed">{item.exampleEn}</span>
                        {isTtsSupported && (
                          <button
                            type="button"
                            onClick={() => speakEnglish(item.exampleEn)}
                            aria-label="예문 발음 듣기"
                            className="shrink-0 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* 하단 페이지네이션 */}
          {totalWordPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={safeWordPage <= 1}
                onClick={() => {
                  setWordPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronLeft className="h-4 w-4" />
                이전 50개
              </button>
              <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                {safeWordPage} / {totalWordPages}
              </span>
              <button
                type="button"
                disabled={safeWordPage >= totalWordPages}
                onClick={() => {
                  setWordPage((p) => Math.min(totalWordPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                다음 50개
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>
      ) : (
        /* 리스트 모드: 미국인 기본 문장 구조 100 */
        <section className="space-y-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            표시 중{' '}
            <strong className="text-slate-900 dark:text-white">
              {filteredPatterns.length}
            </strong>
            개 (★ OPIc 추천 패턴에는 실전 활용 타이밍이 함께 안내됩니다)
          </div>

          {filteredPatterns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              조건에 맞는 문장 구조가 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {filteredPatterns.map((item) => {
                const isMemorized = memorizedPatternIds.has(item.id);
                const isRevealed = revealedPatternIds.has(item.id);
                const hideEn = maskMode === 'hide_en' && !isRevealed;
                const hideKo = maskMode === 'hide_ko' && !isRevealed;

                return (
                  <article
                    key={item.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 shadow-2xs transition sm:p-5 ${
                      isMemorized
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            {item.id.replace('sp_', '#')}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {PATTERN_CATEGORY_LABELS[item.category]}
                          </span>
                          {item.opicRecommended && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                              <Star className="h-3 w-3 fill-current" />
                              OPIc 추천
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleMemorizedPattern(item.id)}
                          aria-pressed={isMemorized}
                          aria-label={isMemorized ? `${item.pattern} 암기 해제` : `${item.pattern} 암기 완료 체크`}
                          title={isMemorized ? '클릭하여 암기 해제' : '암기 완료 체크'}
                          className={`group inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            isMemorized
                              ? 'border-emerald-500 bg-emerald-600 text-white hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {isMemorized ? (
                            <>
                              <Check className="h-3.5 w-3.5 group-hover:hidden" />
                              <RotateCcw className="hidden h-3.5 w-3.5 group-hover:inline-block" />
                              <span className="group-hover:hidden">완료</span>
                              <span className="hidden group-hover:inline">해제</span>
                            </>
                          ) : (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>암기</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-2.5">
                        {hideEn ? (
                          <button
                            type="button"
                            onClick={() => toggleRevealPattern(item.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            영어 문장 구조 확인
                          </button>
                        ) : (
                          <h3 className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                            {item.pattern}
                          </h3>
                        )}

                        {hideKo ? (
                          <button
                            type="button"
                            onClick={() => toggleRevealPattern(item.id)}
                            className="mt-2 inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400"
                          >
                            <EyeOff className="h-3 w-3" />
                            한글 뜻 확인
                          </button>
                        ) : (
                          <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                            {item.meaningKo}
                          </p>
                        )}
                      </div>

                      <p className="mt-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        💡 {item.opicUseCaseKo}
                      </p>
                    </div>

                    {!hideEn && (
                      <div className="mt-3 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-950/60">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                            “{item.exampleEn}”
                          </p>
                          {isTtsSupported && (
                            <button
                              type="button"
                              onClick={() => speakEnglish(item.exampleEn)}
                              aria-label="예문 발음 듣기"
                              title="예문 발음 듣기"
                              className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-400"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        {!hideKo && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {item.exampleKo}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
