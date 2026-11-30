import { Mic, Layers, Timer } from 'lucide-react';
import { SEED_QUESTIONS, SEED_SKELETON_TEMPLATES, SEED_TOPICS } from '../data';

export function PracticePlaceholder() {
  return (
    <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
        <Mic className="h-6 w-6" />
      </div>

      <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
        훈련하기 (Practice) — 다음 단계 구현 예정
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        3단 뼈대 블라인드 인출 카드, 미션 구동사 뱃지, 60~90초 카운트다운 타이머,
        브라우저 음성 녹음 기능이 이곳에 연결됩니다.
      </p>

      <div className="mx-auto mt-6 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Layers className="h-3.5 w-3.5" />
            준비된 서베이 질문
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {SEED_TOPICS.length}주제 · {SEED_QUESTIONS.length}문항
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Timer className="h-3.5 w-3.5" />
            3단 뼈대 템플릿
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {SEED_SKELETON_TEMPLATES.length}종 로드 완료
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Mic className="h-3.5 w-3.5" />
            저장 방식
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            Local IndexedDB
          </p>
        </div>
      </div>
    </section>
  );
}
