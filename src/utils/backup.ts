import { db } from '../db/database';
import {
  getParaphraseChunksLatest,
  getRepetitionSessionsLatest,
} from '../db/paraphraseRepository';
import { getSessionsLatest } from '../db/sessionRepository';
import {
  EXAM_PLAN_STORAGE_KEY,
  MEMORIZED_PATTERNS_STORAGE_KEY,
  MEMORIZED_WORDS_STORAGE_KEY,
  loadExamPlanFromStorage,
  saveExamPlanToStorage,
} from '../hooks/useExamPlan';
import type {
  ExamPlanSettings,
  PracticeSession,
  QuestionType,
} from '../types/opic';
import type {
  ParaphraseChunk,
  ParaphraseStrategy,
  RepetitionSession,
  StuckPhraseReframe,
} from '../types/paraphrase';
import {
  loadDailyMissionProgress,
  saveDailyMissionProgress,
  type DailyMissionProgress,
} from './dailyMissionProgress';
import {
  mirrorAllLocalStateToIndexedDb,
  syncParaphraseChunksMirrorToLocalStorage,
  syncRepetitionSessionsMirrorToLocalStorage,
  syncSessionsMirrorToLocalStorage,
} from './persistenceGuard';

export interface ExportedPracticeSession {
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

export interface ExportedParaphraseChunk {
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

export interface ExportedRepetitionSession {
  questionId: string;
  topicId: string;
  stuckPhrases: StuckPhraseReframe[];
  rounds: Array<{
    roundNumber: 1 | 2 | 3 | 4;
    durationSec: number;
    fluencyScore?: number;
  }>;
  memo?: string;
  createdAt: number;
}

export interface PracticeBackupPayload {
  version: 3;
  app: 'opic-al-trainer';
  exportedAt: string;
  examPlan: ExamPlanSettings;
  memorizedWordIds: string[];
  memorizedPatternIds: string[];
  dailyMissionProgress?: DailyMissionProgress;
  sessions: ExportedPracticeSession[];
  paraphraseChunks?: ExportedParaphraseChunk[];
  repetitionSessions?: ExportedRepetitionSession[];
}

export interface ImportBackupResult {
  importedCount: number;
  skippedCount: number;
  restoredExamPlan: boolean;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function readStoredIds(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return isStringArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mergeStoredIds(key: string, incoming: unknown): void {
  if (typeof window === 'undefined' || !isStringArray(incoming)) return;
  try {
    const current = new Set(readStoredIds(key));
    for (const id of incoming) {
      current.add(id);
    }
    window.localStorage.setItem(key, JSON.stringify(Array.from(current)));
  } catch {
    // 저장 공간 제한 시 무시
  }
}

function toExportedSession(session: PracticeSession): ExportedPracticeSession {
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

function buildDedupeKey(session: {
  questionId: string;
  createdAt: number;
  durationSec: number;
}): string {
  return `${session.createdAt}:${session.questionId}:${session.durationSec}`;
}

function toExportedParaphraseChunk(
  chunk: ParaphraseChunk,
): ExportedParaphraseChunk {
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

function toExportedRepetitionSession(
  session: RepetitionSession,
): ExportedRepetitionSession {
  return {
    questionId: session.questionId,
    topicId: session.topicId,
    stuckPhrases: session.stuckPhrases.map((p) => ({ ...p })),
    rounds: session.rounds.map((r) => ({
      roundNumber: r.roundNumber,
      durationSec: r.durationSec,
      fluencyScore: r.fluencyScore,
    })),
    memo: session.memo,
    createdAt: session.createdAt,
  };
}

/**
 * 오디오 Blob을 제외한 시험 일정, 암기 기록, 모든 학습 세션 및 우회 말하기 메타데이터를 JSON 파일로 다운로드합니다.
 */
export async function exportSessionsToJson(): Promise<number> {
  const [sessions, paraphraseChunks, repetitionSessions] = await Promise.all([
    getSessionsLatest(),
    getParaphraseChunksLatest(),
    getRepetitionSessionsLatest(),
  ]);
  const payload: PracticeBackupPayload = {
    version: 3,
    app: 'opic-al-trainer',
    exportedAt: new Date().toISOString(),
    examPlan: loadExamPlanFromStorage(),
    memorizedWordIds: readStoredIds(MEMORIZED_WORDS_STORAGE_KEY),
    memorizedPatternIds: readStoredIds(MEMORIZED_PATTERNS_STORAGE_KEY),
    dailyMissionProgress: loadDailyMissionProgress(),
    sessions: sessions.map(toExportedSession),
    paraphraseChunks: paraphraseChunks.map(toExportedParaphraseChunk),
    repetitionSessions: repetitionSessions.map(toExportedRepetitionSession),
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `scheduler-opic-backup-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return payload.sessions.length;
}

/**
 * 백업 JSON 문자열(v1/v2 호환)을 검증하고 시험 일정·암기 목록·세션을 복원합니다.
 */
export async function importSessionsFromJson(
  rawJson: string,
): Promise<ImportBackupResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('올바른 JSON 파일 형식이 아닙니다.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('백업 파일의 최상위 형식이 올바르지 않습니다.');
  }

  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record.sessions)) {
    throw new Error('백업 파일에 sessions 배열이 포함되어 있지 않습니다.');
  }

  let restoredExamPlan = false;
  if (
    typeof window !== 'undefined' &&
    typeof record.examPlan === 'object' &&
    record.examPlan !== null
  ) {
    saveExamPlanToStorage(record.examPlan as ExamPlanSettings);
    if (window.localStorage.getItem(EXAM_PLAN_STORAGE_KEY)) {
      restoredExamPlan = true;
    }
  }

  mergeStoredIds(MEMORIZED_WORDS_STORAGE_KEY, record.memorizedWordIds);
  mergeStoredIds(MEMORIZED_PATTERNS_STORAGE_KEY, record.memorizedPatternIds);

  if (
    typeof record.dailyMissionProgress === 'object' &&
    record.dailyMissionProgress !== null
  ) {
    const dp = record.dailyMissionProgress as Record<string, unknown>;
    const currentDaily = loadDailyMissionProgress();
    if (dp.date === currentDaily.date) {
      const mergedVocab = new Set([
        ...currentDaily.warmupVocabItems,
        ...(isStringArray(dp.warmupVocabItems) ? dp.warmupVocabItems : []),
      ]);
      const mergedPatterns = new Set([
        ...currentDaily.warmupPatternItems,
        ...(isStringArray(dp.warmupPatternItems) ? dp.warmupPatternItems : []),
      ]);
      const incomingOverrides: Record<string, boolean> = {};
      if (
        typeof dp.manualOverrides === 'object' &&
        dp.manualOverrides !== null &&
        !Array.isArray(dp.manualOverrides)
      ) {
        for (const [k, v] of Object.entries(
          dp.manualOverrides as Record<string, unknown>,
        )) {
          if (typeof v === 'boolean') incomingOverrides[k] = v;
        }
      }
      saveDailyMissionProgress({
        date: currentDaily.date,
        warmupVocabItems: Array.from(mergedVocab),
        warmupPatternItems: Array.from(mergedPatterns),
        reviewCompleted:
          currentDaily.reviewCompleted || Boolean(dp.reviewCompleted),
        manualOverrides: {
          ...currentDaily.manualOverrides,
          ...incomingOverrides,
        },
      });
    }
  }

  const existingSessions = await db.sessions.toArray();
  const existingKeys = new Set(existingSessions.map(buildDedupeKey));

  const toInsert: Omit<PracticeSession, 'id'>[] = [];
  let skippedCount = 0;

  for (const item of record.sessions) {
    if (typeof item !== 'object' || item === null) {
      skippedCount += 1;
      continue;
    }

    const row = item as Record<string, unknown>;
    const questionId = typeof row.questionId === 'string' ? row.questionId : '';
    const topicId = typeof row.topicId === 'string' ? row.topicId : '';
    const createdAt =
      typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
        ? row.createdAt
        : Date.now();
    const durationSec =
      typeof row.durationSec === 'number' && Number.isFinite(row.durationSec)
        ? Math.max(0, Math.round(row.durationSec))
        : 0;

    if (!questionId || !topicId) {
      skippedCount += 1;
      continue;
    }

    const dedupeKey = buildDedupeKey({ questionId, createdAt, durationSec });
    if (existingKeys.has(dedupeKey)) {
      skippedCount += 1;
      continue;
    }

    existingKeys.add(dedupeKey);
    toInsert.push({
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

  if (toInsert.length > 0) {
    await db.sessions.bulkAdd(toInsert);
  }

  // v3 확장: paraphraseChunks 복원 (v1/v2 백업에서는 생략 가능)
  if (Array.isArray(record.paraphraseChunks)) {
    const existingChunks = await db.paraphraseChunks.toArray();
    const existingChunkKeys = new Set(
      existingChunks.map((c) => `${c.createdAt}:${c.koreanExpression}`),
    );
    const chunksToInsert: Omit<ParaphraseChunk, 'id'>[] = [];
    for (const item of record.paraphraseChunks) {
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
      if (!koreanExpression || !englishParaphrase) continue;
      const createdAt =
        typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
          ? row.createdAt
          : Date.now();
      const dedupeKey = `${createdAt}:${koreanExpression}`;
      if (existingChunkKeys.has(dedupeKey)) continue;
      existingChunkKeys.add(dedupeKey);
      chunksToInsert.push({
        koreanExpression,
        englishParaphrase,
        strategy:
          row.strategy === 'action_scene' ? 'action_scene' : 'emotion_reason',
        topicId: typeof row.topicId === 'string' ? row.topicId : undefined,
        questionId:
          typeof row.questionId === 'string' ? row.questionId : undefined,
        sourceMode:
          row.sourceMode === 'repeat_4x' ? 'repeat_4x' : 'drill_30s',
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
    if (chunksToInsert.length > 0) {
      await db.paraphraseChunks.bulkAdd(chunksToInsert);
    }
  }

  // v3 확장: repetitionSessions 복원 (v1/v2 백업에서는 생략 가능)
  if (Array.isArray(record.repetitionSessions)) {
    const existingRep = await db.repetitionSessions.toArray();
    const existingRepKeys = new Set(
      existingRep.map((r) => `${r.createdAt}:${r.questionId}`),
    );
    const repsToInsert: Omit<RepetitionSession, 'id'>[] = [];
    for (const item of record.repetitionSessions) {
      if (typeof item !== 'object' || item === null) continue;
      const row = item as Record<string, unknown>;
      const questionId =
        typeof row.questionId === 'string' ? row.questionId : '';
      const topicId = typeof row.topicId === 'string' ? row.topicId : '';
      if (!questionId || !topicId) continue;
      const createdAt =
        typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
          ? row.createdAt
          : Date.now();
      const dedupeKey = `${createdAt}:${questionId}`;
      if (existingRepKeys.has(dedupeKey)) continue;
      existingRepKeys.add(dedupeKey);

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

      repsToInsert.push({
        questionId,
        topicId,
        stuckPhrases,
        rounds,
        memo: typeof row.memo === 'string' ? row.memo : undefined,
        createdAt,
      });
    }
    if (repsToInsert.length > 0) {
      await db.repetitionSessions.bulkAdd(repsToInsert);
    }
  }

  await syncSessionsMirrorToLocalStorage();
  await syncParaphraseChunksMirrorToLocalStorage();
  await syncRepetitionSessionsMirrorToLocalStorage();
  await mirrorAllLocalStateToIndexedDb();

  return {
    importedCount: toInsert.length,
    skippedCount,
    restoredExamPlan,
  };
}
