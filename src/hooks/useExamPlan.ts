import { useCallback, useState } from 'react';
import type { EstimatedOpicLevel, ExamPlanSettings } from '../types/opic';
import {
  addDaysYmd,
  createDefaultExamPlan,
  diffDaysYmd,
} from '../utils/roadmapEngine';
import { mirrorLocalKeyToIndexedDb } from '../utils/persistenceGuard';

export const EXAM_PLAN_STORAGE_KEY = 'opic-al-trainer-exam-plan-v1';
export const MEMORIZED_WORDS_STORAGE_KEY = 'opic-al-trainer-memorized-words-v1';
export const MEMORIZED_PATTERNS_STORAGE_KEY =
  'opic-al-trainer-memorized-patterns-v1';

const VALID_LEVELS: readonly EstimatedOpicLevel[] = [
  'IM1',
  'IM2',
  'IM3',
  'IH',
  'AL',
];

function isValidYmd(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidLevel(value: unknown): value is EstimatedOpicLevel {
  return (
    typeof value === 'string' &&
    (VALID_LEVELS as readonly string[]).includes(value)
  );
}

export function sanitizeExamPlan(raw: unknown): ExamPlanSettings {
  const fallback = createDefaultExamPlan();
  if (typeof raw !== 'object' || raw === null) {
    return fallback;
  }

  const obj = raw as Record<string, unknown>;
  const startDate = isValidYmd(obj.startDate)
    ? obj.startDate
    : fallback.startDate;
  let targetExamDate = isValidYmd(obj.targetExamDate)
    ? obj.targetExamDate
    : fallback.targetExamDate;

  if (diffDaysYmd(startDate, targetExamDate) < 4) {
    targetExamDate = addDaysYmd(startDate, 4);
  }

  const dailyGoalRaw =
    typeof obj.dailyGoalSessions === 'number' &&
    Number.isFinite(obj.dailyGoalSessions)
      ? Math.round(obj.dailyGoalSessions)
      : fallback.dailyGoalSessions;

  return {
    startDate,
    targetExamDate,
    currentBaseline: isValidLevel(obj.currentBaseline)
      ? obj.currentBaseline
      : 'IM1',
    targetLevel: isValidLevel(obj.targetLevel) ? obj.targetLevel : 'AL',
    dailyGoalSessions: Math.min(10, Math.max(1, dailyGoalRaw)),
  };
}

export function loadExamPlanFromStorage(): ExamPlanSettings {
  if (typeof window === 'undefined') {
    return createDefaultExamPlan();
  }
  try {
    const raw = window.localStorage.getItem(EXAM_PLAN_STORAGE_KEY);
    if (!raw) {
      const initial = createDefaultExamPlan();
      const serialized = JSON.stringify(initial);
      window.localStorage.setItem(EXAM_PLAN_STORAGE_KEY, serialized);
      void mirrorLocalKeyToIndexedDb(EXAM_PLAN_STORAGE_KEY, serialized);
      return initial;
    }
    return sanitizeExamPlan(JSON.parse(raw));
  } catch {
    return createDefaultExamPlan();
  }
}

export function saveExamPlanToStorage(plan: ExamPlanSettings): ExamPlanSettings {
  const clean = sanitizeExamPlan(plan);
  if (typeof window !== 'undefined') {
    const serialized = JSON.stringify(clean);
    try {
      window.localStorage.setItem(EXAM_PLAN_STORAGE_KEY, serialized);
    } catch {
      // 저장 공간 제한 시 무시
    }
    void mirrorLocalKeyToIndexedDb(EXAM_PLAN_STORAGE_KEY, serialized);
  }
  return clean;
}

export function loadStoredStringCount(storageKey: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string').length;
    }
  } catch {
    // 무시
  }
  return 0;
}

export function useExamPlan() {
  const [plan, setPlan] = useState<ExamPlanSettings>(() =>
    loadExamPlanFromStorage(),
  );

  const updatePlan = useCallback((next: Partial<ExamPlanSettings>) => {
    setPlan((prev) => {
      const merged = saveExamPlanToStorage({ ...prev, ...next });
      return merged;
    });
  }, []);

  const resetPlanToDefault = useCallback(() => {
    const fresh = saveExamPlanToStorage(createDefaultExamPlan());
    setPlan(fresh);
  }, []);

  const reloadPlan = useCallback(() => {
    setPlan(loadExamPlanFromStorage());
  }, []);

  return {
    plan,
    updatePlan,
    resetPlanToDefault,
    reloadPlan,
  };
}
