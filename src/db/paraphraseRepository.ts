import type {
  CreateParaphraseChunkInput,
  CreateRepetitionSessionInput,
  ParaphraseChunk,
  RepetitionSession,
} from '../types/paraphrase';
import { db } from './database';
import {
  syncParaphraseChunksMirrorToLocalStorage,
  syncRepetitionSessionsMirrorToLocalStorage,
} from '../utils/persistenceGuard';

export async function saveParaphraseChunk(
  input: CreateParaphraseChunkInput,
): Promise<number> {
  const chunk: Omit<ParaphraseChunk, 'id'> = {
    koreanExpression: input.koreanExpression.trim(),
    englishParaphrase: input.englishParaphrase.trim(),
    strategy: input.strategy,
    topicId: input.topicId,
    questionId: input.questionId,
    sourceMode: input.sourceMode,
    createdAt: input.createdAt ?? Date.now(),
    reviewCount: input.reviewCount ?? 0,
    lastReviewedAt: input.lastReviewedAt,
  };

  const id = await db.paraphraseChunks.add(chunk);
  if (id === undefined) {
    throw new Error('Failed to persist paraphrase chunk.');
  }
  void syncParaphraseChunksMirrorToLocalStorage();
  return id;
}

export async function getParaphraseChunksLatest(): Promise<ParaphraseChunk[]> {
  return db.paraphraseChunks.orderBy('createdAt').reverse().toArray();
}

export async function incrementParaphraseChunkReview(
  id: number,
): Promise<ParaphraseChunk | undefined> {
  const existing = await db.paraphraseChunks.get(id);
  if (!existing) return undefined;

  const updatedFields = {
    reviewCount: (existing.reviewCount ?? 0) + 1,
    lastReviewedAt: Date.now(),
  };
  await db.paraphraseChunks.update(id, updatedFields);
  void syncParaphraseChunksMirrorToLocalStorage();
  return {
    ...existing,
    ...updatedFields,
  };
}

export async function deleteParaphraseChunk(id: number): Promise<void> {
  await db.paraphraseChunks.delete(id);
  void syncParaphraseChunksMirrorToLocalStorage();
}

export async function saveRepetitionSession(
  input: CreateRepetitionSessionInput,
): Promise<number> {
  // 용량 최적화: Round 1과 Round 4 오디오만 영구 저장
  const sanitizedRounds = input.rounds.map((round) => {
    if (round.roundNumber === 1 || round.roundNumber === 4) {
      return round;
    }
    return {
      roundNumber: round.roundNumber,
      durationSec: round.durationSec,
      fluencyScore: round.fluencyScore,
    };
  });

  const session: Omit<RepetitionSession, 'id'> = {
    questionId: input.questionId,
    topicId: input.topicId,
    stuckPhrases: input.stuckPhrases,
    rounds: sanitizedRounds,
    linkedSessionId: input.linkedSessionId,
    memo: input.memo,
    createdAt: input.createdAt ?? Date.now(),
  };

  const id = await db.repetitionSessions.add(session);
  if (id === undefined) {
    throw new Error('Failed to persist repetition session.');
  }
  void syncRepetitionSessionsMirrorToLocalStorage();
  return id;
}

export async function getRepetitionSessionsLatest(
  limit?: number,
): Promise<RepetitionSession[]> {
  const query = db.repetitionSessions.orderBy('createdAt').reverse();
  if (limit !== undefined && limit > 0) {
    return query.limit(limit).toArray();
  }
  return query.toArray();
}

export async function deleteRepetitionSession(id: number): Promise<void> {
  await db.repetitionSessions.delete(id);
  void syncRepetitionSessionsMirrorToLocalStorage();
}
