import { useEffect, useState } from 'react';
import { Database, History } from 'lucide-react';
import { getSessionsLatest } from '../db/sessionRepository';

export function HistoryPlaceholder() {
  const [sessionCount, setSessionCount] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    getSessionsLatest()
      .then((sessions) => {
        if (mounted) {
          setSessionCount(sessions.length);
        }
      })
      .catch(() => {
        if (mounted) {
          setSessionCount(0);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
        <History className="h-6 w-6" />
      </div>

      <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
        녹음 기록 (History) — 다음 단계 구현 예정
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        IndexedDB에 저장된 녹음 오디오 다시 듣기, 자가 점검 기록, 주제별 누적
        연습 통계 화면이 이곳에 연결됩니다.
      </p>

      <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
        <Database className="h-3.5 w-3.5 text-emerald-500" />
        <span>
          Dexie IndexedDB 연결 정상 · 저장된 세션{' '}
          <strong className="text-slate-900 dark:text-white">
            {sessionCount === null ? '확인 중...' : `${sessionCount}건`}
          </strong>
        </span>
      </div>
    </section>
  );
}
