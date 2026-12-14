import { useEffect, useState } from 'react';
import { Bookmark, Repeat, Timer } from 'lucide-react';
import { getParaphraseChunksLatest } from '../db/paraphraseRepository';
import { STORAGE_HYDRATED_EVENT } from '../utils/persistenceGuard';
import { ChunkVault } from './paraphrase/ChunkVault';
import { ParaphraseDrill } from './paraphrase/ParaphraseDrill';
import { RepetitionLoop } from './paraphrase/RepetitionLoop';

type ParaphraseSubTab = 'drill' | 'repetition' | 'vault';

export function ParaphraseView() {
  const [subTab, setSubTab] = useState<ParaphraseSubTab>('drill');
  const [vaultRefreshSignal, setVaultRefreshSignal] = useState(0);
  const [chunkCount, setChunkCount] = useState<number>(0);

  useEffect(() => {
    void getParaphraseChunksLatest()
      .then((list) => setChunkCount(list.length))
      .catch(() => {
        // 무시
      });
  }, [vaultRefreshSignal]);

  useEffect(() => {
    const handleHydrated = () => {
      setVaultRefreshSignal((n) => n + 1);
    };
    window.addEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    return () => {
      window.removeEventListener(STORAGE_HYDRATED_EVENT, handleHydrated);
    };
  }, []);

  const handleDataSaved = () => {
    setVaultRefreshSignal((n) => n + 1);
  };

  return (
    <div className="space-y-5">
      {/* 상단 헤더 & 3단 세그먼트 탭 */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            우회 말하기 &amp; 4회 반복
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            한국어 압축 표현의 번역 병목을 끊고, 4회 반복으로 영어 덩어리를
            입에 붙입니다.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="우회 말하기 하위 모드"
          className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'drill'}
            onClick={() => setSubTab('drill')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
              subTab === 'drill'
                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            <span>30초 드릴</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'repetition'}
            onClick={() => setSubTab('repetition')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
              subTab === 'repetition'
                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>4회 반복</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'vault'}
            onClick={() => setSubTab('vault')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
              subTab === 'vault'
                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>내 표현함</span>
            {chunkCount > 0 && (
              <span className="rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-950/90 dark:text-indigo-300">
                {chunkCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* 선택된 서브 뷰 */}
      {subTab === 'drill' && (
        <ParaphraseDrill onChunkSaved={handleDataSaved} />
      )}
      {subTab === 'repetition' && (
        <RepetitionLoop onSaved={handleDataSaved} />
      )}
      {subTab === 'vault' && (
        <ChunkVault
          refreshSignal={vaultRefreshSignal}
          onGoToDrill={() => setSubTab('drill')}
          onCountChange={setChunkCount}
        />
      )}
    </div>
  );
}
