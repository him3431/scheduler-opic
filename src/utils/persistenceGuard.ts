import { db } from '../db/database';
import type { PracticeSession, QuestionType } from '../types/opic';
import type {
  ParaphraseChunk,
  ParaphraseStrategy,
  RepetitionSession,
  StuckPhraseReframe,
} from '../types/paraphrase';

export const STORAGE_HYDRATED_EVENT = 'opic-al-storage-hydrated';

export const SESSIONS_MIRROR_STORAGE_KEY =
  'opic-al-trainer-sessions-mirror-v1';
export const PARAPHRASE_CHUNKS_MIRROR_STORAGE_KEY =
  'opic-al-trainer-paraphrase-chunks-mirror-v1';
export const REPETITION_SESSIONS_MIRROR_STORAGE_KEY =
  'opic-al-trainer-repetition-sessions-mirror-v1';

// Workbox precache와 완전히 분리된 사용자 데이터 전용 CacheStorage (3중 보호 계층)
const USER_BACKUP_CACHE_NAME = 'opic-al-user-backup-v1';
const USER_BACKUP_CACHE_URL = '/__opic-al-user-state-snapshot__.json';

const EXAM_PLAN_KEY = 'opic-al-trainer-exam-plan-v1';
const MEMORIZED_WORDS_KEY = 'opic-al-trainer-memorized-words-v1';
const MEMORIZED_PATTERNS_KEY = 'opic-al-trainer-memorized-patterns-v1';
const DAILY_MISSION_KEY = 'opic-al-trainer-daily-mission-progress-v1';
const LOCAL_KEY_TIMESTAMPS_KEY = 'opic-al-trainer-local-key-timestamps-v1';

const MIRRORED_LOCAL_STORAGE_KEYS = [
  EXAM_PLAN_KEY,
  MEMORIZED_WORDS_KEY,
  MEMORIZED_PATTERNS_KEY,
  DAILY_MISSION_KEY,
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

interface MirroredParaphraseChunk {
  koreanExpression: string;
  englishParaphrase: string;
  strategy: ParaphraseStrategy;
  topicId?: string;
  questionId?: string;
  sourceMode: 'drill_30s' | 'repeat_4x';
  createdAt: number;
  reviewCount: number;
  lastReviewedAt?: number;
}

interface MirroredRepetitionSession {
  questionId: string;
  topicId: string;
  stuckPhrases: StuckPhraseReframe[];
  rounds: Array<{
    roundNumber: 1 | 2 | 3 | 4;
    durationSec: number;
    fluencyScore?: number;
  }>;
  linkedSessionId?: number;
  memo?: string;
  createdAt: number;
}

interface CacheSnapshotPayload {
  version: 1;
  savedAt: number;
  localKeys: Record<string, string>;
  localKeyTimestamps?: Record<string, number>;
  sessions: MirroredSessionMetadata[];
  paraphraseChunks: MirroredParaphraseChunk[];
  repetitionSessions: MirroredRepetitionSession[];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function safeReadLocal(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocal(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장 공간 제한 또는 private 모드에서는 조용히 무시
  }
}

function readLocalKeyTimestamps(): Record<string, number> {
  const raw = safeReadLocal(LOCAL_KEY_TIMESTAMPS_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeLocalKeyTimestamp(key: string, updatedAt: number): void {
  const current = readLocalKeyTimestamps();
  current[key] = updatedAt;
  safeWriteLocal(LOCAL_KEY_TIMESTAMPS_KEY, JSON.stringify(current));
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

function toMirroredChunk(chunk: ParaphraseChunk): MirroredParaphraseChunk {
  return {
    koreanExpression: chunk.koreanExpression,
    englishParaphrase: chunk.englishParaphrase,
    strategy: chunk.strategy,
    topicId: chunk.topicId,
    questionId: chunk.questionId,
    sourceMode: chunk.sourceMode,
    createdAt: chunk.createdAt,
    reviewCount: chunk.reviewCount,
    lastReviewedAt: chunk.lastReviewedAt,
  };
}

function toMirroredRepetition(
  session: RepetitionSession,
): MirroredRepetitionSession {
  return {
    questionId: session.questionId,
    topicId: session.topicId,
    stuckPhrases: session.stuckPhrases.map((p) => ({ ...p })),
    rounds: session.rounds.map((r) => ({
      roundNumber: r.roundNumber,
      durationSec: r.durationSec,
      fluencyScore: r.fluencyScore,
    })),
    linkedSessionId: session.linkedSessionId,
    memo: session.memo,
    createdAt: session.createdAt,
  };
}

function sanitizeMirroredSessions(raw: unknown): Omit<PracticeSession, 'id'>[] {
  if (!Array.isArray(raw)) return [];
  const restored: Omit<PracticeSession, 'id'>[] = [];
  for (const item of raw) {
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
}

function sanitizeMirroredChunks(raw: unknown): Omit<ParaphraseChunk, 'id'>[] {
  if (!Array.isArray(raw)) return [];
  const restored: Omit<ParaphraseChunk, 'id'>[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const koreanExpression =
      typeof row.koreanExpression === 'string'
        ? row.koreanExpression.trim()
        : '';
    const englishParaphrase =
      typeof row.englishParaphrase === 'string'
        ? row.englishParaphrase.trim()
        : '';
    const createdAt =
      typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
        ? row.createdAt
        : 0;
    if (!koreanExpression || !englishParaphrase || createdAt <= 0) continue;

    restored.push({
      koreanExpression,
      englishParaphrase,
      strategy:
        row.strategy === 'action_scene' ? 'action_scene' : 'emotion_reason',
      topicId: typeof row.topicId === 'string' ? row.topicId : undefined,
      questionId:
        typeof row.questionId === 'string' ? row.questionId : undefined,
      sourceMode: row.sourceMode === 'repeat_4x' ? 'repeat_4x' : 'drill_30s',
      createdAt,
      reviewCount:
        typeof row.reviewCount === 'number' && Number.isFinite(row.reviewCount)
          ? Math.max(0, Math.round(row.reviewCount))
          : 0,
      lastReviewedAt:
        typeof row.lastReviewedAt === 'number' &&
        Number.isFinite(row.lastReviewedAt)
          ? row.lastReviewedAt
          : undefined,
    });
  }
  return restored;
}

function sanitizeMirroredRepetitions(
  raw: unknown,
): Omit<RepetitionSession, 'id'>[] {
  if (!Array.isArray(raw)) return [];
  const restored: Omit<RepetitionSession, 'id'>[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const questionId = typeof row.questionId === 'string' ? row.questionId : '';
    const topicId = typeof row.topicId === 'string' ? row.topicId : '';
    const createdAt =
      typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
        ? row.createdAt
        : 0;
    if (!questionId || !topicId || createdAt <= 0) continue;

    const rawStuck = Array.isArray(row.stuckPhrases) ? row.stuckPhrases : [];
    const stuckPhrases: StuckPhraseReframe[] = rawStuck
      .filter(
        (p): p is Record<string, unknown> =>
          typeof p === 'object' && p !== null,
      )
      .map((p) => ({
        korean: typeof p.korean === 'string' ? p.korean : '',
        englishReframe:
          typeof p.englishReframe === 'string' ? p.englishReframe : '',
        strategy:
          p.strategy === 'action_scene'
            ? ('action_scene' as const)
            : ('emotion_reason' as const),
      }))
      .filter((p) => p.korean && p.englishReframe);

    const rawRounds = Array.isArray(row.rounds) ? row.rounds : [];
    const rounds = rawRounds
      .filter(
        (r): r is Record<string, unknown> =>
          typeof r === 'object' && r !== null,
      )
      .map((r) => ({
        roundNumber: (r.roundNumber === 2 ||
        r.roundNumber === 3 ||
        r.roundNumber === 4
          ? r.roundNumber
          : 1) as 1 | 2 | 3 | 4,
        durationSec:
          typeof r.durationSec === 'number' && Number.isFinite(r.durationSec)
            ? Math.max(0, Math.round(r.durationSec))
            : 0,
        fluencyScore:
          typeof r.fluencyScore === 'number' ? r.fluencyScore : undefined,
      }));

    restored.push({
      questionId,
      topicId,
      stuckPhrases,
      rounds,
      linkedSessionId:
        typeof row.linkedSessionId === 'number'
          ? row.linkedSessionId
          : undefined,
      memo: typeof row.memo === 'string' ? row.memo : undefined,
      createdAt,
    });
  }
  return restored;
}

function readJsonArrayFromLocal(key: string): unknown {
  const raw = safeReadLocal(key);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function readCacheSnapshot(): Promise<CacheSnapshotPayload | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(USER_BACKUP_CACHE_NAME);
    const res = await cache.match(USER_BACKUP_CACHE_URL);
    if (!res) return null;
    const parsed: unknown = await res.json();
    if (typeof parsed !== 'object' || parsed === null) return null;
    return parsed as CacheSnapshotPayload;
  } catch {
    return null;
  }
}

/**
 * 현재 앱의 모든 학습 설정·암기·세션·우회 표현 메타데이터를 CacheStorage(3중 백업 계층)에 저장합니다.
 */
export async function syncSnapshotToCacheStorage(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const [sessions, chunks, repetitions] = await Promise.all([
      db.sessions.orderBy('createdAt').reverse().toArray(),
      db.paraphraseChunks.orderBy('createdAt').reverse().toArray(),
      db.repetitionSessions.orderBy('createdAt').reverse().toArray(),
    ]);

    const localKeys: Record<string, string> = {};
    for (const key of MIRRORED_LOCAL_STORAGE_KEYS) {
      const raw = safeReadLocal(key);
      if (raw !== null) {
        localKeys[key] = raw;
      }
    }
    const localKeyTimestamps = readLocalKeyTimestamps();

    const snapshot: CacheSnapshotPayload = {
      version: 1,
      savedAt: Date.now(),
      localKeys,
      localKeyTimestamps,
      sessions: sessions.map(toMirroredSession),
      paraphraseChunks: chunks.map(toMirroredChunk),
      repetitionSessions: repetitions.map(toMirroredRepetition),
    };

    const cache = await window.caches.open(USER_BACKUP_CACHE_NAME);
    await cache.put(
      USER_BACKUP_CACHE_URL,
      new Response(JSON.stringify(snapshot), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }),
    );
  } catch {
    // CacheStorage 미지원 또는 제한 환경에서는 무시
  }
}

/**
 * localStorage의 특정 키 값을 IndexedDB(appState) 및 CacheStorage에도 다중 백업합니다.
 */
export async function mirrorLocalKeyToIndexedDb(
  storageKey: string,
  valueJson: string,
): Promise<void> {
  if (typeof window === 'undefined') return;
  const updatedAt = Date.now();
  // 비동기 백업 완료 전 새로고침/종료되더라도 최신 변경(암기 해제 포함)이 우선되도록 동기 기록
  writeLocalKeyTimestamp(storageKey, updatedAt);
  try {
    await db.appState.put({
      key: storageKey,
      valueJson,
      updatedAt,
    });
  } catch {
    // IndexedDB 미지원·제한 환경에서는 조용히 무시
  }
  void syncSnapshotToCacheStorage();
}

/**
 * IndexedDB의 sessions 메타데이터(오디오 Blob 제외)를 localStorage와 CacheStorage에 미러링합니다.
 */
export async function syncSessionsMirrorToLocalStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const rows = await db.sessions.orderBy('createdAt').reverse().toArray();
    const compact = rows.map(toMirroredSession);
    safeWriteLocal(SESSIONS_MIRROR_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // 무시
  }
  void syncSnapshotToCacheStorage();
}

/**
 * IndexedDB의 paraphraseChunks를 localStorage와 CacheStorage에 미러링합니다.
 */
export async function syncParaphraseChunksMirrorToLocalStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const rows = await db.paraphraseChunks
      .orderBy('createdAt')
      .reverse()
      .toArray();
    const compact = rows.map(toMirroredChunk);
    safeWriteLocal(
      PARAPHRASE_CHUNKS_MIRROR_STORAGE_KEY,
      JSON.stringify(compact),
    );
  } catch {
    // 무시
  }
  void syncSnapshotToCacheStorage();
}

/**
 * IndexedDB의 repetitionSessions 메타데이터(오디오 Blob 제외)를 localStorage와 CacheStorage에 미러링합니다.
 */
export async function syncRepetitionSessionsMirrorToLocalStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const rows = await db.repetitionSessions
      .orderBy('createdAt')
      .reverse()
      .toArray();
    const compact = rows.map(toMirroredRepetition);
    safeWriteLocal(
      REPETITION_SESSIONS_MIRROR_STORAGE_KEY,
      JSON.stringify(compact),
    );
  } catch {
    // 무시
  }
  void syncSnapshotToCacheStorage();
}

/**
 * 현재 localStorage의 모든 학습 설정/암기 키를 IndexedDB(appState) 및 CacheStorage로 동기화합니다.
 */
export async function mirrorAllLocalStateToIndexedDb(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const records = [];
    for (const key of MIRRORED_LOCAL_STORAGE_KEYS) {
      const raw = safeReadLocal(key);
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
  void syncSnapshotToCacheStorage();
}

interface TimestampedCandidate {
  raw: string | null | undefined;
  updatedAt: number;
}

function resolveStringIdJsonCandidates(
  candidates: TimestampedCandidate[],
): { value: string; updatedAt: number } | null {
  const valid: Array<{ normalized: string; updatedAt: number }> = [];
  for (const candidate of candidates) {
    if (!candidate.raw) continue;
    try {
      const parsed: unknown = JSON.parse(candidate.raw);
      if (isStringArray(parsed)) {
        const deduped = Array.from(new Set(parsed));
        valid.push({
          normalized: JSON.stringify(deduped),
          updatedAt: candidate.updatedAt,
        });
      }
    } catch {
      // 무시
    }
  }
  if (valid.length === 0) return null;
  if (valid.length === 1) {
    return { value: valid[0].normalized, updatedAt: valid[0].updatedAt };
  }

  // 타임스탬프가 기록된 최신 쓰기를 우선 적용하여 의도적인 암기 해제가 구버전 백업으로 복원되지 않도록 보호
  const maxUpdatedAt = Math.max(...valid.map((v) => v.updatedAt));
  if (maxUpdatedAt > 0) {
    const latest = valid.find((v) => v.updatedAt === maxUpdatedAt)!;
    return { value: latest.normalized, updatedAt: latest.updatedAt };
  }

  // 레거시 데이터(타임스탬프 없음)는 기존 합집합 병합 유지
  const merged = new Set<string>();
  for (const item of valid) {
    const parsed = JSON.parse(item.normalized) as string[];
    for (const id of parsed) merged.add(id);
  }
  return { value: JSON.stringify(Array.from(merged)), updatedAt: 0 };
}

function mergeDailyProgressCandidates(
  candidates: Array<string | null | undefined>,
): string | null {
  interface ParsedDaily {
    date: string;
    warmupVocabItems: string[];
    warmupPatternItems: string[];
    reviewCompleted: boolean;
    manualOverrides: Record<string, boolean>;
  }
  const parsedList: ParsedDaily[] = [];
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (typeof obj?.date !== 'string') continue;
      const overrides: Record<string, boolean> = {};
      if (
        typeof obj.manualOverrides === 'object' &&
        obj.manualOverrides !== null &&
        !Array.isArray(obj.manualOverrides)
      ) {
        for (const [k, v] of Object.entries(
          obj.manualOverrides as Record<string, unknown>,
        )) {
          if (typeof v === 'boolean') overrides[k] = v;
        }
      }
      parsedList.push({
        date: obj.date,
        warmupVocabItems: isStringArray(obj.warmupVocabItems)
          ? obj.warmupVocabItems
          : [],
        warmupPatternItems: isStringArray(obj.warmupPatternItems)
          ? obj.warmupPatternItems
          : [],
        reviewCompleted: Boolean(obj.reviewCompleted),
        manualOverrides: overrides,
      });
    } catch {
      // 무시
    }
  }
  if (parsedList.length === 0) return null;

  // 가장 최신 날짜 기준으로 같은 날짜의 진행 데이터를 합집합 병합
  const latestDate = parsedList
    .map((p) => p.date)
    .sort()
    .pop()!;
  const sameDate = parsedList.filter((p) => p.date === latestDate);
  const vocab = new Set<string>();
  const patterns = new Set<string>();
  let reviewCompleted = false;
  const manualOverrides: Record<string, boolean> = {};

  for (const item of sameDate) {
    for (const v of item.warmupVocabItems) vocab.add(v);
    for (const p of item.warmupPatternItems) patterns.add(p);
    if (item.reviewCompleted) reviewCompleted = true;
    Object.assign(manualOverrides, item.manualOverrides);
  }

  return JSON.stringify({
    date: latestDate,
    warmupVocabItems: Array.from(vocab),
    warmupPatternItems: Array.from(patterns),
    reviewCompleted,
    manualOverrides,
  });
}

function pickBestExamPlanCandidate(
  candidates: Array<string | null | undefined>,
): string | null {
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed?.startDate === 'string' &&
        typeof parsed?.targetExamDate === 'string'
      ) {
        return raw;
      }
    } catch {
      // 무시
    }
  }
  return null;
}

/**
 * 앱 시작 시 IndexedDB <-> localStorage <-> CacheStorage 3중 스토리지를 상호 검증하고
 * 데이터 유실 없이 스마트 병합(Union) 복구를 수행합니다.
 */
export async function hydratePersistedState(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const [storedStates, cacheSnapshot] = await Promise.all([
      db.appState.toArray().catch(() => []),
      readCacheSnapshot(),
    ]);

    const idbStateMap = new Map(storedStates.map((r) => [r.key, r]));
    const cacheKeys = cacheSnapshot?.localKeys ?? {};
    const cacheKeyTimestamps = cacheSnapshot?.localKeyTimestamps ?? {};
    const localKeyTimestamps = readLocalKeyTimestamps();
    const now = Date.now();
    const toMirrorToIdb: { key: string; valueJson: string; updatedAt: number }[] =
      [];

    // 1. 설정·암기·일일 미션 키 3중 스마트 병합
    for (const key of MIRRORED_LOCAL_STORAGE_KEYS) {
      const localRaw = safeReadLocal(key);
      const idbRecord = idbStateMap.get(key);
      const idbRaw = idbRecord?.valueJson ?? null;
      const cacheRaw = cacheKeys[key] ?? null;

      let resolved: string | null = null;
      let resolvedUpdatedAt = now;
      if (key === MEMORIZED_WORDS_KEY || key === MEMORIZED_PATTERNS_KEY) {
        const result = resolveStringIdJsonCandidates([
          { raw: localRaw, updatedAt: localKeyTimestamps[key] ?? 0 },
          { raw: idbRaw, updatedAt: idbRecord?.updatedAt ?? 0 },
          {
            raw: cacheRaw,
            updatedAt:
              cacheKeyTimestamps[key] ??
              (cacheRaw !== null ? (cacheSnapshot?.savedAt ?? 0) : 0),
          },
        ]);
        if (result) {
          resolved = result.value;
          resolvedUpdatedAt = result.updatedAt > 0 ? result.updatedAt : now;
        }
      } else if (key === DAILY_MISSION_KEY) {
        resolved = mergeDailyProgressCandidates([localRaw, idbRaw, cacheRaw]);
      } else if (key === EXAM_PLAN_KEY) {
        // 기존 저장된 플랜(IDB -> localStorage -> Cache) 우선 보존
        resolved = pickBestExamPlanCandidate([localRaw, idbRaw, cacheRaw]);
      }

      if (resolved !== null) {
        if (localRaw !== resolved) {
          safeWriteLocal(key, resolved);
          if (key === MEMORIZED_WORDS_KEY || key === MEMORIZED_PATTERNS_KEY) {
            writeLocalKeyTimestamp(key, resolvedUpdatedAt);
          }
        }
        if (idbRaw !== resolved) {
          toMirrorToIdb.push({
            key,
            valueJson: resolved,
            updatedAt: resolvedUpdatedAt,
          });
        }
      }
    }

    if (toMirrorToIdb.length > 0) {
      await db.appState.bulkPut(toMirrorToIdb);
    }

    // 2. sessions 3중 병합 복구 (중복 제거 키: createdAt:questionId:durationSec)
    const idbSessions = await db.sessions.toArray();
    const sessionKeys = new Set(
      idbSessions.map((s) => `${s.createdAt}:${s.questionId}:${s.durationSec}`),
    );
    const backupSessions = [
      ...sanitizeMirroredSessions(
        readJsonArrayFromLocal(SESSIONS_MIRROR_STORAGE_KEY),
      ),
      ...sanitizeMirroredSessions(cacheSnapshot?.sessions ?? []),
    ];
    const missingSessions: Omit<PracticeSession, 'id'>[] = [];
    for (const s of backupSessions) {
      const k = `${s.createdAt}:${s.questionId}:${s.durationSec}`;
      if (!sessionKeys.has(k)) {
        sessionKeys.add(k);
        missingSessions.push(s);
      }
    }
    if (missingSessions.length > 0) {
      await db.sessions.bulkAdd(missingSessions);
    }
    if (idbSessions.length > 0 || missingSessions.length > 0) {
      await syncSessionsMirrorToLocalStorage();
    }

    // 3. paraphraseChunks 3중 병합 복구 (중복 제거 키: createdAt:koreanExpression)
    const idbChunks = await db.paraphraseChunks.toArray();
    const chunkKeys = new Set(
      idbChunks.map((c) => `${c.createdAt}:${c.koreanExpression}`),
    );
    const backupChunks = [
      ...sanitizeMirroredChunks(
        readJsonArrayFromLocal(PARAPHRASE_CHUNKS_MIRROR_STORAGE_KEY),
      ),
      ...sanitizeMirroredChunks(cacheSnapshot?.paraphraseChunks ?? []),
    ];
    const missingChunks: Omit<ParaphraseChunk, 'id'>[] = [];
    for (const c of backupChunks) {
      const k = `${c.createdAt}:${c.koreanExpression}`;
      if (!chunkKeys.has(k)) {
        chunkKeys.add(k);
        missingChunks.push(c);
      }
    }
    if (missingChunks.length > 0) {
      await db.paraphraseChunks.bulkAdd(missingChunks);
    }
    if (idbChunks.length > 0 || missingChunks.length > 0) {
      await syncParaphraseChunksMirrorToLocalStorage();
    }

    // 4. repetitionSessions 3중 병합 복구 (중복 제거 키: createdAt:questionId)
    const idbReps = await db.repetitionSessions.toArray();
    const repKeys = new Set(idbReps.map((r) => `${r.createdAt}:${r.questionId}`));
    const backupReps = [
      ...sanitizeMirroredRepetitions(
        readJsonArrayFromLocal(REPETITION_SESSIONS_MIRROR_STORAGE_KEY),
      ),
      ...sanitizeMirroredRepetitions(cacheSnapshot?.repetitionSessions ?? []),
    ];
    const missingReps: Omit<RepetitionSession, 'id'>[] = [];
    for (const r of backupReps) {
      const k = `${r.createdAt}:${r.questionId}`;
      if (!repKeys.has(k)) {
        repKeys.add(k);
        missingReps.push(r);
      }
    }
    if (missingReps.length > 0) {
      await db.repetitionSessions.bulkAdd(missingReps);
    }
    if (idbReps.length > 0 || missingReps.length > 0) {
      await syncRepetitionSessionsMirrorToLocalStorage();
    }

    await syncSnapshotToCacheStorage();
  } catch {
    // 스토리지 접근 실패 시 앱 부팅을 막지 않음
  } finally {
    window.dispatchEvent(new CustomEvent(STORAGE_HYDRATED_EVENT));
  }
}
