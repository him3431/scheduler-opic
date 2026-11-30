import type { PhrasalVerb, Question } from '../types/opic';

/**
 * 스마트폰의 ChatGPT / Gemini 앱에 바로 붙여넣어
 * ACTFL OPIc AL 기준 시제 이탈(Tense Drift)·3단 구조·구어체 업그레이드 첨삭을 받을 수 있는 프롬프트를 생성합니다.
 */
export function buildAiEvaluationPrompt(params: {
  question: Question;
  missionVerbs: readonly PhrasalVerb[];
  transcript: string;
  durationSec: number;
  targetSeconds: number;
  maxSilenceSec: number;
}): string {
  const {
    question,
    missionVerbs,
    transcript,
    durationSec,
    targetSeconds,
    maxSilenceSec,
  } = params;

  const trimmedTranscript = transcript.trim();
  const missionList = missionVerbs.map((pv) => pv.expression).join(', ');

  return [
    '당신은 ACTFL OPIc 수석 채점관이자 IM1 학습자를 AL(Advanced Low)로 끌어올리는 실전 영어 스피킹 코치입니다.',
    '아래 나의 OPIc 실전 발화 데이터를 분석해 한국어로 명확하고 실행 가능한 첨삭을 해주세요.',
    '',
    '### 1. 문항 및 발화 메타데이터',
    `- 질문 유형: ${question.type} (필수 시제: ${question.requiredTense})`,
    `- 영어 질문: "${question.promptEn}"`,
    `- 미션 구동사: ${missionList}`,
    `- 발화 시간: ${durationSec}초 (목표 ${targetSeconds}초) / 최대 침묵: ${maxSilenceSec.toFixed(1)}초`,
    '',
    '### 2. 내 발화 스크립트 (STT 인식 결과)',
    trimmedTranscript
      ? `"${trimmedTranscript}"`
      : '"(여기에 내가 말한 영어 내용이나 음성 인식을 붙여넣어 주세요)"',
    '',
    '### 3. 요청하는 채점 및 교정 항목 (순서대로 작성)',
    '1) **예상 등급 (IM1 / IM2 / IM3 / IH / AL)** 및 5대 지표 점수(구조·시제 일관성·구동사 활용·어휘 다양성·유창성 각 5점 만점)',
    '2) **Red-Flag 시제 이탈 & 비문 교정 (최대 3개):** 특히 과거 시제 문항에서 현재 시제로 미끄러진 부분(Tense Drift)이나 어색한 직역을 원문 vs 자연스러운 AL 구어체로 비교하고, 입으로 3번 반복할 문장으로 뽑아주세요.',
    question.type === 'ROLEPLAY_PROBLEM'
      ? '3) **롤플레이 대안 점검:** 실행 가능한 대안 2가지가 명확히 제시되었는지 평가해 주세요.'
      : '3) **3단 뼈대 점검:** [도입 - 본론 - 결론] 흐름이 자연스럽게 이어졌는지 평가해 주세요.',
    '4) **내 스토리 기반 90초 AL 업그레이드 버전:** 딱딱한 에세이투가 아니라, 내가 말한 내용·사실을 그대로 살리되 미션 구동사와 자연스러운 필러(Come to think of it, Long story short 등)를 녹인 원어민 구어체 스크립트로 다시 써주세요.',
    '5) **오늘 외울 핵심 스피킹 청크 3개:** (한글 상황 힌트 -> 영어 표현 덩어리)',
  ].join('\n');
}
