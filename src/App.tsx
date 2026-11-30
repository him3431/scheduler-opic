import { useEffect, useState } from 'react';
import {
  BookOpen,
  GraduationCap,
  History,
  Mic,
  Moon,
  Sun,
} from 'lucide-react';
import { FoundationsView } from './components/FoundationsView';
import { HistoryView } from './components/HistoryView';
import { PracticeStage } from './components/PracticeStage';
import { VocabView } from './components/VocabView';

type TabId = 'foundations' | 'practice' | 'vocab' | 'history';
type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'opic-al-trainer-theme';

const NAV_TABS: {
  id: TabId;
  labelKo: string;
  labelEn: string;
  icon: typeof Mic;
}[] = [
  { id: 'foundations', labelKo: '단어·문장', labelEn: 'Core', icon: GraduationCap },
  { id: 'practice', labelKo: '훈련하기', labelEn: 'Practice', icon: Mic },
  { id: 'vocab', labelKo: '구동사·어휘', labelEn: 'Vocab', icon: BookOpen },
  { id: 'history', labelKo: '녹음 기록', labelEn: 'History', icon: History },
];

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark';
}

function App() {
  const [activeTab, setActiveTab] = useState<TabId>('practice');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Header & Navigation */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-4">
            {/* Brand */}
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-xs">
                AL
              </div>
              <div>
                <h1 className="text-base font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
                  OPIc AL Trainer
                </h1>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Local-First Speaking Studio
                </p>
              </div>
            </div>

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
                    className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.labelKo}</span>
                    <span className="text-xs opacity-65">({tab.labelEn})</span>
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

          {/* Mobile Tab Navigation */}
          <nav
            aria-label="모바일 주요 메뉴"
            className="grid grid-cols-4 gap-1 pb-3 md:hidden"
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
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition ${
                    isActive
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.labelKo}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        {activeTab === 'foundations' && <FoundationsView />}
        {activeTab === 'practice' && <PracticeStage />}
        {activeTab === 'vocab' && <VocabView />}
        {activeTab === 'history' && <HistoryView />}
      </main>
    </div>
  );
}

export default App;
