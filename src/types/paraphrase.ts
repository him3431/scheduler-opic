import type { SurveyCategoryId } from './opic';

export type ParaphraseStrategy = 'emotion_reason' | 'action_scene';

/** 30초 우회 드릴용 시드 카드 */
export interface KoreanPromptCard {
  id: string;
  koreanExpression: string;
  contextHint: string;
  topicIds: SurveyCategoryId[];
  hints: {
    emotionReason: string;
    actionScene: string;
  };
  sampleChunks: string[];
  linkedPhrasalVerbIds?: string[];
}

/** 사용자가 직접 생성·저장한 우회 표현 (Chunk Vault) */
export interface ParaphraseChunk {
  id?: number;
  koreanExpression: string;
  englishParaphrase: string;
  strategy: ParaphraseStrategy;
  topicId?: SurveyCategoryId | (string & {});
  questionId?: string;
  sourceMode: 'drill_30s' | 'repeat_4x';
  createdAt: number;
  reviewCount: number;
  lastReviewedAt?: number;
}

export type CreateParaphraseChunkInput = Omit<
  ParaphraseChunk,
  'id' | 'createdAt' | 'reviewCount' | 'lastReviewedAt'
> & {
  createdAt?: number;
  reviewCount?: number;
  lastReviewedAt?: number;
};

/** 4회 반복 훈련의 개별 회차 데이터 */
export interface RepetitionRound {
  roundNumber: 1 | 2 | 3 | 4;
  durationSec: number;
  fluencyScore?: number;
  audioBlob?: Blob;
  mimeType?: string;
}

export interface StuckPhraseReframe {
  korean: string;
  englishReframe: string;
  strategy: ParaphraseStrategy;
}

/** 4회 반복 스토리텔링 세션 */
export interface RepetitionSession {
  id?: number;
  questionId: string;
  topicId: SurveyCategoryId | (string & {});
  stuckPhrases: StuckPhraseReframe[];
  rounds: RepetitionRound[];
  linkedSessionId?: number;
  memo?: string;
  createdAt: number;
}

export type CreateRepetitionSessionInput = Omit<
  RepetitionSession,
  'id' | 'createdAt'
> & {
  createdAt?: number;
};
