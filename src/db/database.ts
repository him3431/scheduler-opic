import Dexie, { type EntityTable } from 'dexie';
import type { PracticeSession } from '../types/opic';

export class OpicTrainerDatabase extends Dexie {
  sessions!: EntityTable<PracticeSession, 'id'>;

  constructor(dbName = 'OpicALTrainerDB') {
    super(dbName);

    this.version(1).stores({
      sessions: '++id, questionId, topicId, createdAt, selfCheckPassed',
    });

    this.version(2).stores({
      sessions:
        '++id, questionId, topicId, questionType, createdAt, selfCheckPassed',
    });
  }
}

export const db = new OpicTrainerDatabase();
