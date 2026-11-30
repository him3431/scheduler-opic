export type TopicGroup = 'OUTDOOR_ACTIVE' | 'CULTURE_MEDIA' | 'RELAX_SPACE';

export type SurveyCategoryId =
  | 'movie'
  | 'park'
  | 'cafe'
  | 'music'
  | 'bicycle'
  | 'jogging'
  | 'walking'
  | 'staycation';

export type QuestionType =
  | 'DESCRIPTION'       // 묘사 (현재 시제 중심)
  | 'ROUTINE'           // 습관/루틴 (현재 시제 + 빈도 부사)
  | 'PAST_EXPERIENCE'   // 과거 경험 (과거 시제 일관성 핵심)
  | 'ROLEPLAY_ASK'      // 11번: 질문하기
  | 'ROLEPLAY_PROBLEM'  // 12번: 문제 해결 & 대안 2개
  | 'COMPARISON_ISSUE'; // 14~15번: 과거 vs 현재 비교 / 사회 이슈

export type TargetLevelStage = 1 | 2 | 3 | 4 | 5;

export type RequiredTense = 'PRESENT' | 'PAST' | 'MIXED';

export interface VocabItem {
  word: string;
  meaningKo: string;
}

export interface Topic {
  id: SurveyCategoryId | (string & {});
  nameKo: string;
  nameEn: string;
  group: TopicGroup;
  keyVocab: VocabItem[];
}

export interface SkeletonHints {
  intro: string;
  body: string;
  conclusion: string;
}

export interface Question {
  id: string;
  topicId: SurveyCategoryId | (string & {});
  type: QuestionType;
  minStage: TargetLevelStage;
  promptEn: string;
  promptKoHint: string;
  targetSeconds: number; // Stage 1: 60s, Stage 2: 75s, Stage 3+: 90s
  requiredTense: RequiredTense;
  recommendedPhrasalVerbIds: string[];
  skeletonHints: SkeletonHints;
}

export interface PhrasalVerb {
  id: string;
  expression: string;
  meaningKo: string;
  nuanceNote: string;
  exampleEn: string;
  /** 실시간 STT에서 시제 변화(과거형, -ing 등)를 모두 잡기 위한 매칭 패턴 */
  sttMatchPatterns: string[];
}

export type SkeletonSlotKey = 'intro' | 'body' | 'conclusion';

export interface SkeletonSlotTemplate {
  key: SkeletonSlotKey;
  labelKo: string;
  roleKo: string;
  targetRatioPercent: number;
  starterPatterns: string[];
  fillers: string[];
  tipKo: string;
}

export interface SkeletonPatternTemplate {
  id: string;
  questionType: QuestionType;
  titleKo: string;
  targetTense: RequiredTense;
  descriptionKo: string;
  slots: Record<SkeletonSlotKey, SkeletonSlotTemplate>;
}

export interface SeedTopicsData {
  universalFillers: string[];
  topics: Topic[];
  questions: Question[];
}

export type RedFlagCategory =
  | 'TENSE_DRIFT'
  | 'GRAMMAR'
  | 'UNNATURAL_LITERAL'
  | 'REPETITIVE_WORD';

export interface RedFlagItem {
  category: RedFlagCategory;
  originalSentence: string;
  correctedSentence: string;
  explanationKo: string;
  completedRepeats: number; // 3회 도달 시 통과
}

export type EstimatedOpicLevel = 'IM1' | 'IM2' | 'IM3' | 'IH' | 'AL';

export interface AIFeedbackScores {
  structure: number;        // 1~5 (3단 뼈대 및 문단 논리성)
  tenseConsistency: number; // 1~5 (특히 과거 시제 유지율)
  phrasalVerbUsage: number; // 1~5 (구동사 자연스러움)
  vocabDiversity: number;   // 1~5 (반복 어휘 탈피)
  fluencyEstimate: number;  // 1~5 (침묵 및 필러 활용)
}

export interface SuggestedSRSChunk {
  frontKoPrompt: string; // 한글 상황 힌트
  backEnChunk: string;   // 입으로 꺼내야 할 AL 표현 덩어리
  tags: string[];
}

export interface AIFeedback {
  estimatedLevel: EstimatedOpicLevel;
  scores: AIFeedbackScores;
  overallCommentKo: string;
  redFlags: RedFlagItem[];
  alUpgradedVersion: string;
  suggestedSrsChunks: SuggestedSRSChunk[];
}

export interface RecordingAttempt {
  id?: number;
  questionId: string;
  createdAt: number;
  durationSec: number;
  maxSilenceSec: number;
  transcript: string;
  detectedPhrasalVerbIds: string[];
  audioBlob?: Blob;
  feedback?: AIFeedback;
}

export interface PracticeSession {
  id?: number;
  questionId: string;
  topicId: SurveyCategoryId | (string & {});
  questionType?: QuestionType;
  createdAt: number;
  durationSec: number;
  targetPhrasalVerbs: string[];
  usedPhrasalVerbs: string[];
  audioBlob?: Blob;
  mimeType: string;
  selfCheckPassed: boolean;
  memo: string;
  transcript?: string;
  maxSilenceSec?: number;
  blindListening?: boolean;
}

export type RoadmapStepId = 1 | 2 | 3 | 4;

export type QuestionCategoryGroup =
  | 'ALL'
  | 'BASIC'
  | 'PAST'
  | 'ROLEPLAY'
  | 'COMPARISON';

export interface ExamPlanSettings {
  startDate: string; // YYYY-MM-DD
  targetExamDate: string; // YYYY-MM-DD
  currentBaseline: EstimatedOpicLevel;
  targetLevel: EstimatedOpicLevel;
  dailyGoalSessions: number;
}

export interface PracticePreset {
  id: string;
  topicId?: string;
  categoryGroup?: QuestionCategoryGroup;
  questionId?: string;
  targetSeconds?: 60 | 75 | 90;
  blindListening?: boolean;
  stepLabel?: string;
}

export interface ExitGateCriterion {
  id: string;
  labelKo: string;
  current: number;
  target: number;
  unit: string;
  passed: boolean;
}

export interface RoadmapStepProgress {
  stepId: RoadmapStepId;
  titleKo: string;
  subtitleKo: string;
  targetLevelLabel: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  durationDays: number;
  weekRangeLabel: string;
  status: 'completed' | 'active' | 'upcoming';
  actionItemsKo: string[];
  strategyTipKo: string;
  criteria: ExitGateCriterion[];
  completionPercent: number;
  isGatePassed: boolean;
  preset: Omit<PracticePreset, 'id'>;
}

export type DailyMissionAction =
  | { type: 'practice'; preset: Omit<PracticePreset, 'id'> }
  | { type: 'vocab' }
  | { type: 'foundations'; subTab: 'words' | 'patterns' }
  | { type: 'history' };

export interface DailyMissionItem {
  id: string;
  badgeKo: string;
  titleKo: string;
  descriptionKo: string;
  durationLabel: string;
  completed: boolean;
  ctaLabelKo: string;
  action: DailyMissionAction;
}

export interface DailyActivityCell {
  date: string; // YYYY-MM-DD
  count: number;
  passedCount: number;
  durationSec: number;
  isToday: boolean;
}

export type CreatePracticeSessionInput = Omit<PracticeSession, 'id' | 'createdAt'> & {
  createdAt?: number;
};

export interface TopicSessionStats {
  topicId: string;
  totalSessions: number;
  passedSessions: number;
  totalDurationSec: number;
  avgDurationSec: number;
  lastPracticedAt: number | null;
  uniquePhrasalVerbsUsed: string[];
}

export interface SRSCard {
  id?: number;
  frontKoPrompt: string;
  backEnChunk: string;
  sourceQuestionId?: string;
  tags: string[];
  // SM-2 Parameters
  intervalDays: number; // 다음 복습까지의 간격 (일)
  repetition: number;   // 연속 성공 횟수
  easeFactor: number;   // 기본값 2.5 (최소 1.3)
  nextReviewAt: number; // Timestamp (ms)
}

export type CoreWordCategory =
  | 'DAILY_ROUTINE'
  | 'FEELING_DESC'
  | 'PLACE_TRAVEL'
  | 'LEISURE_MEDIA'
  | 'PEOPLE_WORK'
  | 'FOOD_CAFE'
  | 'HEALTH_EXERCISE'
  | 'PAST_EVENT'
  | 'OPINION_COMPARE'
  | 'CONNECTOR_ACTION';

export interface CoreWord {
  id: string;
  word: string;
  pos: string;
  meaningKo: string;
  category: CoreWordCategory;
  exampleEn: string;
}

export type SentencePatternCategory =
  | 'OPINION'
  | 'DESCRIPTION'
  | 'ROUTINE'
  | 'PAST_STORY'
  | 'FEELING_REASON'
  | 'COMPARISON'
  | 'ROLEPLAY';

export interface SentencePattern {
  id: string;
  pattern: string;
  meaningKo: string;
  category: SentencePatternCategory;
  opicRecommended: boolean;
  opicUseCaseKo: string;
  exampleEn: string;
  exampleKo: string;
}
