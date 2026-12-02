import { db } from '../db/database';
import type { PracticeSession, QuestionType } from '../types/opic';

export const SESSIONS_MIRROR_STORAGE_KEY =
  'opic-al-trainer-sessions-mirror-v1';

const MIRRORED_LOCAL_STORAGE_KEYS = [
  'opic-al-trainer-exam-plan-v1',
  'opic-al-trainer-memorized-words-v1',
  'opic-al-trainer-memorized-patterns-v1',
  'opic-al-trainer-daily-mission-progress-v1',
] as const;

interface MirroredSessionMetadata {
  questionId: string;
  topicId: string;
  questionType?: QuestionType;
  createdAt: number;
  durationSec: number;
  targetPhrasalVerbs: string[];
  usedPhrasalVerbs: string[];
  mimeType: string;
  selfCheckPassed: boolean;
  memo: string;
  transcript?: string;
  maxSilenceSec?: number;
  blindListening?: boolean;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function toMirroredSession(session: PracticeSession): MirroredSessionMetadata {
  return {
    questionId: session.questionId,
    topicId: session.topicId,
    questionType: session.questionType,
    createdAt: session.createdAt,
    durationSec: session.durationSec,
    targetPhrasalVerbs: [...session.targetPhrasalVerbs],
    usedPhrasalVerbs: [...session.usedPhrasalVerbs],
    mimeType: session.mimeType || 'audio/webm',
    selfCheckPassed: Boolean(session.selfCheckPassed),
    memo: session.memo ?? '',
    transcript: session.transcript,
    maxSilenceSec: session.maxSilenceSec,
    blindListening: session.blindListening,
  };
}

/**
 * localStorage의 특정 키 값을 IndexedDB(appState)에도 이중 백업합니다.
 */
export async function mirrorLocalKeyToIndexedDb(
  storageKey: string,
  valueJson: string,
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await db.appState.put({
      key: storageKey,
      valueJson,
      updatedAt: Date.now(),
    });
  } catch {
    // IndexedDB 미지원·제한 환경에서는 조용히 무시
  }
}

/**
 * IndexedDB의 세션 메타데이터(오디오 Blob 제외)를 localStorage에 미러링합니다.
 * 업데이트/브라우저 정리로 IndexedDB가 비워져도 학습 이력·스트릭·Exit Gate가 유지됩니다.
 */
export async function syncSessionsMirrorToLocalStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const rows = await db.sessions.orderBy('createdAt').reverse().toArray();
    const compact = rows.map(toMirroredSession);
    window.localStorage.setItem(
      SESSIONS_MIRROR_STORAGE_KEY,
      JSON.stringify(compact),
    );
  } catch {
    // 저장 공간 제한 또는 private 모드에서는 조용히 무시
  }
}

/**
 * 현재 localStorage의 모든 학습 설정/암기 키를 IndexedDB(appState)로 동기화합니다.
 */
export async function mirrorAllLocalStateToIndexedDb(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const records = [];
    for (const key of MIRRORED_LOCAL_STORAGE_KEYS) {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        records.push({ key, valueJson: raw, updatedAt: now });
      }
    }
    if (records.length > 0) {
      await db.appState.bulkPut(records);
    }
  } catch {
    // 무시
  }
}

function readSessionsMirrorFromLocalStorage(): Omit<PracticeSession, 'id'>[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SESSIONS_MIRROR_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const restored: Omit<PracticeSession, 'id'>[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const row = item as Record<string, unknown>;
      const questionId = typeof row.questionId === 'string' ? row.questionId : '';
      const topicId = typeof row.topicId === 'string' ? row.topicId : '';
      const createdAt =
        typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
          ? row.createdAt
          : 0;
      const durationSec =
        typeof row.durationSec === 'number' && Number.isFinite(row.durationSec)
          ? Math.max(0, Math.round(row.durationSec))
          : 0;
      if (!questionId || !topicId || createdAt <= 0) continue;

      restored.push({
        questionId,
        topicId,
        questionType:
          typeof row.questionType === 'string'
            ? (row.questionType as QuestionType)
            : undefined,
        createdAt,
        durationSec,
        targetPhrasalVerbs: isStringArray(row.targetPhrasalVerbs)
          ? row.targetPhrasalVerbs
          : [],
        usedPhrasalVerbs: isStringArray(row.usedPhrasalVerbs)
          ? row.usedPhrasalVerbs
          : [],
        mimeType: typeof row.mimeType === 'string' ? row.mimeType : 'audio/webm',
        selfCheckPassed: Boolean(row.selfCheckPassed),
        memo: typeof row.memo === 'string' ? row.memo : '',
        transcript:
          typeof row.transcript === 'string' ? row.transcript : undefined,
        maxSilenceSec:
          typeof row.maxSilenceSec === 'number' ? row.maxSilenceSec : undefined,
        blindListening:
          typeof row.blindListening === 'boolean'
            ? row.blindListening
            : undefined,
      });
    }
    return restored;
  } catch {
    return [];
  }
}

/**
 * 앱 시작 시 localStorage <-> IndexedDB 간 학습 이력·설정을 상호 검증 및 자동 복구합니다.
 * 앱 업데이트나 한쪽 스토리지 초기화가 발생해도 기존 학습 이력을 보존합니다.
 */
export async function hydratePersistedState(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    // 1. localStorage <-> IndexedDB(appState) 양방향 복구 및 동기화
    const storedStates = await db.appState.toArray();
    const stateMap = new Map(storedStates.map((r) => [r.key, r.valueJson]));
    const toMirror: { key: string; valueJson: string; updatedAt: number }[] = [];
    const now = Date.now();

    for (const key of MIRRORED_LOCAL_STORAGE_KEYS) {
      const localRaw = window.localStorage.getItem(key);
      const idbRaw = stateMap.get(key);

      if (localRaw === null && idbRaw !== undefined) {
        try {
          window.localStorage.setItem(key, idbRaw);
        } catch {
          // 무시
        }
      } else if (localRaw !== null && localRaw !== idbRaw) {
        toMirror.push({ key, valueJson: localRaw, updatedAt: now });
      }
    }

    if (toMirror.length > 0) {
      await db.appState.bulkPut(toMirror);
    }

    // 2. IndexedDB(sessions) <-> localStorage(sessions mirror) 복구 및 동기화
    const sessionCount = await db.sessions.count();
    if (sessionCount === 0) {
      const mirrored = readSessionsMirrorFromLocalStorage();
      if (mirrored.length > 0) {
        await db.sessions.bulkAdd(mirrored);
      }
    } else {
      await syncSessionsMirrorToLocalStorage();
    }
  } catch {
    // 스토리지 접근 실패 시 앱 부팅을 막지 않음
  }
}
