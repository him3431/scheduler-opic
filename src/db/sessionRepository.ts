import { SEED_QUESTIONS, SEED_TOPICS } from '../data';
import type {
  CreatePracticeSessionInput,
  PracticeSession,
  TopicSessionStats,
} from '../types/opic';
import { db } from './database';
import { syncSessionsMirrorToLocalStorage } from '../utils/persistenceGuard';

const QUESTION_TYPE_BY_ID = new Map(
  SEED_QUESTIONS.map((q) => [q.id, q.type]),
);

/**
 * 녹음 연습 세션을 IndexedDB에 저장하고 생성된 ID를 반환합니다.
 */
export async function saveSession(
  input: CreatePracticeSessionInput,
): Promise<number> {
  const session: Omit<PracticeSession, 'id'> = {
    ...input,
    questionType:
      input.questionType ?? QUESTION_TYPE_BY_ID.get(input.questionId),
    createdAt: input.createdAt ?? Date.now(),
  };

  const id = await db.sessions.add(session);
  if (id === undefined) {
    throw new Error('Failed to persist practice session.');
  }
  void syncSessionsMirrorToLocalStorage();
  return id;
}

/**
 * 저장된 세션을 최신순(createdAt 내림차순)으로 조회합니다.
 */
export async function getSessionsLatest(
  limit?: number,
): Promise<PracticeSession[]> {
  const query = db.sessions.orderBy('createdAt').reverse();
  if (limit !== undefined && limit > 0) {
    return query.limit(limit).toArray();
  }
  return query.toArray();
}

/**
 * 특정 서베이 주제(topicId)의 세션을 최신순으로 조회합니다.
 */
export async function getSessionsByTopic(
  topicId: string,
): Promise<PracticeSession[]> {
  const rows = await db.sessions.where('topicId').equals(topicId).toArray();
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 단일 세션을 ID로 조회합니다.
 */
export async function getSessionById(
  id: number,
): Promise<PracticeSession | undefined> {
  return db.sessions.get(id);
}

/**
 * 기존 세션의 일부 필드(예: 메모, 자가 점검 통과 여부 등)를 업데이트합니다.
 */
export async function updateSession(
  id: number,
  patch: Partial<Omit<PracticeSession, 'id'>>,
): Promise<number> {
  const updated = await db.sessions.update(id, patch);
  void syncSessionsMirrorToLocalStorage();
  return updated;
}

/**
 * 특정 세션을 ID로 삭제합니다.
 */
export async function deleteSession(id: number): Promise<void> {
  await db.sessions.delete(id);
  void syncSessionsMirrorToLocalStorage();
}

/**
 * 전체 8개 서베이 주제(및 추가 주제)별 연습 통계를 집계합니다.
 */
export async function getTopicStats(): Promise<TopicSessionStats[]> {
  const allSessions = await db.sessions.toArray();

  const buckets = new Map<
    string,
    {
      totalSessions: number;
      passedSessions: number;
      totalDurationSec: number;
      lastPracticedAt: number | null;
      phrasalVerbSet: Set<string>;
    }
  >();

  // 기본 8개 서베이 주제를 0건 상태로 초기화
  for (const topic of SEED_TOPICS) {
    buckets.set(topic.id, {
      totalSessions: 0,
      passedSessions: 0,
      totalDurationSec: 0,
      lastPracticedAt: null,
      phrasalVerbSet: new Set<string>(),
    });
  }

  for (const session of allSessions) {
    let bucket = buckets.get(session.topicId);
    if (!bucket) {
      bucket = {
        totalSessions: 0,
        passedSessions: 0,
        totalDurationSec: 0,
        lastPracticedAt: null,
        phrasalVerbSet: new Set<string>(),
      };
      buckets.set(session.topicId, bucket);
    }

    bucket.totalSessions += 1;
    if (session.selfCheckPassed) {
      bucket.passedSessions += 1;
    }
    bucket.totalDurationSec += session.durationSec;
    if (
      bucket.lastPracticedAt === null ||
      session.createdAt > bucket.lastPracticedAt
    ) {
      bucket.lastPracticedAt = session.createdAt;
    }
    for (const pv of session.usedPhrasalVerbs) {
      bucket.phrasalVerbSet.add(pv);
    }
  }

  return Array.from(buckets.entries()).map(([topicId, bucket]) => ({
    topicId,
    totalSessions: bucket.totalSessions,
    passedSessions: bucket.passedSessions,
    totalDurationSec: bucket.totalDurationSec,
    avgDurationSec:
      bucket.totalSessions > 0
        ? Math.round(bucket.totalDurationSec / bucket.totalSessions)
        : 0,
    lastPracticedAt: bucket.lastPracticedAt,
    uniquePhrasalVerbsUsed: Array.from(bucket.phrasalVerbSet),
  }));
}
