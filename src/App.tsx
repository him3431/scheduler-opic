import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  GraduationCap,
  History,
  Mic,
  Moon,
  Repeat,
  Sun,
} from 'lucide-react';
import { FoundationsView } from './components/FoundationsView';
import { HistoryView } from './components/HistoryView';
import { ParaphraseView } from './components/ParaphraseView';
import { PracticeStage } from './components/PracticeStage';
import { RoadmapView } from './components/RoadmapView';
import { VocabView } from './components/VocabView';
import type { DailyMissionAction, PracticePreset } from './types/opic';

type TabId =
  | 'roadmap'
  | 'practice'
  | 'paraphrase'
  | 'foundations'
  | 'vocab'
  | 'history';
type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'opic-al-trainer-theme';

const NAV_TABS: {
  id: TabId;
  labelKo: string;
  shortKo: string;
  labelEn: string;
  icon: typeof Mic;
}[] = [
  {
    id: 'roadmap',
    labelKo: '홈 · 로드맵',
    shortKo: '플랜',
    labelEn: 'Plan',
    icon: CalendarCheck,
  },
  {
    id: 'practice',
    labelKo: '훈련하기',
    shortKo: '훈련',
    labelEn: 'Practice',
    icon: Mic,
  },
  {
    id: 'paraphrase',
    labelKo: '우회 말하기',
    shortKo: '우회',
    labelEn: 'Paraphrase',
    icon: Repeat,
  },
  {
    id: 'foundations',
    labelKo: '단어 · 패턴',
    shortKo: '패턴·단어',
    labelEn: 'Core',
    icon: GraduationCap,
  },
  {
    id: 'vocab',
    labelKo: '구동사 · 어휘',
    shortKo: '구동사',
    labelEn: 'Vocab',
    icon: BookOpen,
  },
  {
    id: 'history',
    labelKo: '녹음 기록',
    shortKo: '기록',
    labelEn: 'History',
    icon: History,
  },
];

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark';
}

function App() {
  const [activeTab, setActiveTab] = useState<TabId>('roadmap');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [practicePreset, setPracticePreset] = useState<PracticePreset | null>(
    null,
  );
  const [foundationsSubTab, setFoundationsSubTab] = useState<
    'words' | 'patterns'
  >('words');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        theme === 'dark' ? '#020617' : '#ffffff',
      );
    }
  }, [theme]);

  useEffect(() => {
    // 모바일 브라우저의 자동 저장소 정리(IndexedDB 초기화)로부터 녹음 데이터 보호 요청
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {
        // 권한 미지원 또는 거부 시 무시
      });
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleNavigateAction = useCallback((action: DailyMissionAction) => {
    if (action.type === 'practice') {
      setPracticePreset({
        id: `preset_${Date.now()}`,
        ...action.preset,
      });
      setActiveTab('practice');
    } else if (action.type === 'vocab') {
      setActiveTab('vocab');
    } else if (action.type === 'foundations') {
      setFoundationsSubTab(action.subTab);
      setActiveTab('foundations');
    } else if (action.type === 'history') {
      setActiveTab('history');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Header (모바일 슬림 헤더 + 데스크톱 탭 바) */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between gap-4 md:h-16">
            {/* Brand */}
            <button
              type="button"
              onClick={() => setActiveTab('roadmap')}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-xs font-extrabold text-white shadow-xs md:h-9 md:w-9 md:text-sm">
                AL
              </div>
              <div>
                <h1 className="text-sm font-bold leading-tight tracking-tight text-slate-900 dark:text-white md:text-base">
                  OPIc AL Scheduler
                </h1>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  IM1 → AL 4-Step Trainer
                </p>
              </div>
            </button>

            {/* Desktop Tab Navigation */}
            <nav
              aria-label="주요 메뉴"
              className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/90 md:flex"
            >
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.labelKo}</span>
                  </button>
                );
              })}
            </nav>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
              }
              title={theme === 'dark' ? '라이트 모드' : '다크 모드'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content (모바일 하단 탭 바 여백 확보) */}
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 md:pb-12">
        {activeTab === 'roadmap' && (
          <RoadmapView onNavigateAction={handleNavigateAction} />
        )}
        {activeTab === 'practice' && <PracticeStage preset={practicePreset} />}
        {activeTab === 'paraphrase' && <ParaphraseView />}
        {activeTab === 'foundations' && (
          <FoundationsView initialSubTab={foundationsSubTab} />
        )}
        {activeTab === 'vocab' && <VocabView />}
        {activeTab === 'history' && <HistoryView />}
      </main>

      {/* Mobile Bottom Fixed Navigation Bar (스마트폰 한 손 조작 최적화) */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-950/95 md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-6 px-1 py-1.5">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition active:scale-[0.96] ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                    isActive
                      ? 'bg-indigo-100/90 dark:bg-indigo-950/80'
                      : 'bg-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{tab.shortKo}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
