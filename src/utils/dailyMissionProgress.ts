import { mirrorLocalKeyToIndexedDb } from './persistenceGuard';

export const DAILY_MISSION_PROGRESS_STORAGE_KEY =
  'opic-al-trainer-daily-mission-progress-v1';

export const DAILY_WARMUP_TARGET_ITEMS = 3;

export interface DailyMissionProgress {
  date: string; // YYYY-MM-DD (로컬 날짜 기준, 자정이 지나면 자동 초기화)
  /** 구동사·주제 어휘 예열에서 오늘 확인한 항목 키 목록 */
  warmupVocabItems: string[];
  /** 패턴·단어 예열에서 오늘 확인/암기한 항목 ID 목록 */
  warmupPatternItems: string[];
  /** 오늘 교정·복기 활동(기록 재생, 메모 저장, AI 첨삭 프롬프트 복사 등) 완료 여부 */
  reviewCompleted: boolean;
  /** 사용자가 로드맵 체크박스에서 수동으로 토글한 완료 상태 (missionId -> boolean) */
  manualOverrides: Record<string, boolean>;
}

function toLocalYmd(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function createEmptyDailyMissionProgress(
  dateYmd: string = toLocalYmd(),
): DailyMissionProgress {
  return {
    date: dateYmd,
    warmupVocabItems: [],
    warmupPatternItems: [],
    reviewCompleted: false,
    manualOverrides: {},
  };
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim().length > 0) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

function sanitizeManualOverrides(raw: unknown): Record<string, boolean> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'boolean') {
      result[key] = value;
    }
  }
  return result;
}

export function loadDailyMissionProgress(
  now: Date = new Date(),
): DailyMissionProgress {
  const todayYmd = toLocalYmd(now);
  if (typeof window === 'undefined') {
    return createEmptyDailyMissionProgress(todayYmd);
  }
  try {
    const raw = window.localStorage.getItem(DAILY_MISSION_PROGRESS_STORAGE_KEY);
    if (!raw) {
      return createEmptyDailyMissionProgress(todayYmd);
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return createEmptyDailyMissionProgress(todayYmd);
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.date !== todayYmd) {
      return createEmptyDailyMissionProgress(todayYmd);
    }
    return {
      date: todayYmd,
      warmupVocabItems: sanitizeStringArray(obj.warmupVocabItems),
      warmupPatternItems: sanitizeStringArray(obj.warmupPatternItems),
      reviewCompleted: Boolean(obj.reviewCompleted),
      manualOverrides: sanitizeManualOverrides(obj.manualOverrides),
    };
  } catch {
    return createEmptyDailyMissionProgress(todayYmd);
  }
}

export function saveDailyMissionProgress(
  progress: DailyMissionProgress,
): DailyMissionProgress {
  if (typeof window !== 'undefined') {
    const serialized = JSON.stringify(progress);
    try {
      window.localStorage.setItem(
        DAILY_MISSION_PROGRESS_STORAGE_KEY,
        serialized,
      );
    } catch {
      // 저장 공간 제한 시 조용히 무시
    }
    void mirrorLocalKeyToIndexedDb(
      DAILY_MISSION_PROGRESS_STORAGE_KEY,
      serialized,
    );
  }
  return progress;
}

export function recordDailyWarmupVocab(
  itemKeys: readonly string[],
  now: Date = new Date(),
): DailyMissionProgress {
  const current = loadDailyMissionProgress(now);
  if (itemKeys.length === 0) return current;
  const merged = new Set(current.warmupVocabItems);
  for (const key of itemKeys) {
    if (key.trim().length > 0) {
      merged.add(key);
    }
  }
  const next: DailyMissionProgress = {
    ...current,
    warmupVocabItems: Array.from(merged),
  };
  return saveDailyMissionProgress(next);
}

export function recordDailyWarmupPattern(
  itemIds: readonly string[],
  now: Date = new Date(),
): DailyMissionProgress {
  const current = loadDailyMissionProgress(now);
  if (itemIds.length === 0) return current;
  const merged = new Set(current.warmupPatternItems);
  for (const id of itemIds) {
    if (id.trim().length > 0) {
      merged.add(id);
    }
  }
  const next: DailyMissionProgress = {
    ...current,
    warmupPatternItems: Array.from(merged),
  };
  return saveDailyMissionProgress(next);
}

export function markDailyReviewCompleted(
  now: Date = new Date(),
): DailyMissionProgress {
  const current = loadDailyMissionProgress(now);
  if (current.reviewCompleted) return current;
  const next: DailyMissionProgress = {
    ...current,
    reviewCompleted: true,
  };
  return saveDailyMissionProgress(next);
}

export function setDailyMissionManualOverride(
  missionId: string,
  completed: boolean,
  now: Date = new Date(),
): DailyMissionProgress {
  const current = loadDailyMissionProgress(now);
  const next: DailyMissionProgress = {
    ...current,
    manualOverrides: {
      ...current.manualOverrides,
      [missionId]: completed,
    },
  };
  return saveDailyMissionProgress(next);
}
