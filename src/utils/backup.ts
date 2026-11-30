import { db } from '../db/database';
import { getSessionsLatest } from '../db/sessionRepository';
import type { PracticeSession } from '../types/opic';

export interface ExportedPracticeSession {
  questionId: string;
  topicId: string;
  createdAt: number;
  durationSec: number;
  targetPhrasalVerbs: string[];
  usedPhrasalVerbs: string[];
  mimeType: string;
  selfCheckPassed: boolean;
  memo: string;
}

export interface PracticeBackupPayload {
  version: 1;
  app: 'opic-al-trainer';
  exportedAt: string;
  sessions: ExportedPracticeSession[];
}

export interface ImportBackupResult {
  importedCount: number;
  skippedCount: number;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function toExportedSession(session: PracticeSession): ExportedPracticeSession {
  return {
    questionId: session.questionId,
    topicId: session.topicId,
    createdAt: session.createdAt,
    durationSec: session.durationSec,
    targetPhrasalVerbs: [...session.targetPhrasalVerbs],
    usedPhrasalVerbs: [...session.usedPhrasalVerbs],
    mimeType: session.mimeType || 'audio/webm',
    selfCheckPassed: Boolean(session.selfCheckPassed),
    memo: session.memo ?? '',
  };
}

function buildDedupeKey(session: {
  questionId: string;
  createdAt: number;
  durationSec: number;
}): string {
  return `${session.createdAt}:${session.questionId}:${session.durationSec}`;
}

/**
 * 오디오 Blob을 제외한 모든 학습 세션 메타데이터를 JSON 파일로 다운로드합니다.
 */
export async function exportSessionsToJson(): Promise<number> {
  const sessions = await getSessionsLatest();
  const payload: PracticeBackupPayload = {
    version: 1,
    app: 'opic-al-trainer',
    exportedAt: new Date().toISOString(),
    sessions: sessions.map(toExportedSession),
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `opic-al-trainer-backup-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // 브라우저가 다운로드를 시작할 수 있도록 다음 틱에 URL 해제
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return payload.sessions.length;
}

/**
 * 백업 JSON 문자열을 검증하고 중복되지 않은 세션을 IndexedDB에 저장합니다.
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
    });
  }

  if (toInsert.length > 0) {
    await db.sessions.bulkAdd(toInsert);
  }

  return {
    importedCount: toInsert.length,
    skippedCount,
  };
}
