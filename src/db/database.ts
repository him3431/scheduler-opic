import Dexie, { type EntityTable } from 'dexie';
import type { PracticeSession } from '../types/opic';
import type { ParaphraseChunk, RepetitionSession } from '../types/paraphrase';

export interface PersistedAppStateRecord {
  key: string;
  valueJson: string;
  updatedAt: number;
}

export class OpicTrainerDatabase extends Dexie {
  sessions!: EntityTable<PracticeSession, 'id'>;
  appState!: EntityTable<PersistedAppStateRecord, 'key'>;
  paraphraseChunks!: EntityTable<ParaphraseChunk, 'id'>;
  repetitionSessions!: EntityTable<RepetitionSession, 'id'>;

  constructor(dbName = 'OpicALTrainerDB') {
    super(dbName);

    this.version(1).stores({
      sessions: '++id, questionId, topicId, createdAt, selfCheckPassed',
    });

    this.version(2).stores({
      sessions:
        '++id, questionId, topicId, questionType, createdAt, selfCheckPassed',
    });

    // v3: 기존 sessions 테이블을 그대로 유지하면서 localStorage 설정·암기 이력 이중화 백업 테이블 추가
    this.version(3).stores({
      sessions:
        '++id, questionId, topicId, questionType, createdAt, selfCheckPassed',
      appState: 'key, updatedAt',
    });

    // v4: 우회 말하기 Chunk 저장소 및 4회 반복 훈련 세션 테이블 추가 (기존 sessions, appState 유지)
    this.version(4).stores({
      sessions:
        '++id, questionId, topicId, questionType, createdAt, selfCheckPassed',
      appState: 'key, updatedAt',
      paraphraseChunks:
        '++id, topicId, questionId, strategy, sourceMode, createdAt',
      repetitionSessions: '++id, questionId, topicId, createdAt',
    });

    // PWA 업데이트나 다중 탭에서 스키마 업그레이드가 블로킹되지 않도록 기존 연결을 안전하게 닫음
    this.on('versionchange', () => {
      this.close();
    });
  }
}

export const db = new OpicTrainerDatabase();
