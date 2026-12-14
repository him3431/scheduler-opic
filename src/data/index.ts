import type {
  CoreWord,
  PhrasalVerb,
  Question,
  SeedTopicsData,
  SkeletonPatternTemplate,
  Topic,
} from '../types/opic';
import { CORE_WORDS_PART_1 } from './coreWordsPart1';
import { CORE_WORDS_PART_2 } from './coreWordsPart2';
import { CORE_WORDS_PART_3 } from './coreWordsPart3';
import { CORE_WORDS_PART_4 } from './coreWordsPart4';
import rawPhrasalVerbs from './seedPhrasalVerbs.json';
import rawSkeletonTemplates from './seedSkeletonTemplates.json';
import rawTopicsData from './seedTopics.json';

export { CORE_SENTENCE_PATTERNS_100 } from './coreSentencePatterns100';
export { KOREAN_PROMPT_CARDS } from './koreanPrompts';

const typedTopicsData = rawTopicsData as SeedTopicsData;

export const UNIVERSAL_FILLERS: readonly string[] =
  typedTopicsData.universalFillers;

export const SEED_TOPICS: readonly Topic[] = typedTopicsData.topics;

export const SEED_QUESTIONS: readonly Question[] = typedTopicsData.questions;

export const SEED_PHRASAL_VERBS: readonly PhrasalVerb[] =
  rawPhrasalVerbs as PhrasalVerb[];

export const SEED_SKELETON_TEMPLATES: readonly SkeletonPatternTemplate[] =
  rawSkeletonTemplates as SkeletonPatternTemplate[];

const ALL_CORE_WORD_TUPLES = [
  ...CORE_WORDS_PART_1,
  ...CORE_WORDS_PART_2,
  ...CORE_WORDS_PART_3,
  ...CORE_WORDS_PART_4,
] as const;

export const CORE_WORDS_1000: readonly CoreWord[] = ALL_CORE_WORD_TUPLES.map(
  ([word, pos, meaningKo, category, exampleEn], index) => ({
    id: `cw_${String(index + 1).padStart(4, '0')}`,
    word,
    pos,
    meaningKo,
    category,
    exampleEn,
  }),
);
