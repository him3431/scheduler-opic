import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PhrasalVerb } from '../types/opic';

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternativeLike;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  item(index: number): SpeechRecognitionResultLike;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 발화 텍스트에서 대상 구동사의 변형 패턴(sttMatchPatterns) 사용 여부를 감지합니다.
 */
export function detectPhrasalVerbIds(
  transcript: string,
  targets: readonly PhrasalVerb[],
): string[] {
  const normalized = normalizeText(transcript);
  if (!normalized || targets.length === 0) return [];

  const matched: string[] = [];

  for (const pv of targets) {
    const patterns =
      pv.sttMatchPatterns.length > 0 ? pv.sttMatchPatterns : [pv.expression];

    const found = patterns.some((pattern) => {
      const normalizedPattern = normalizeText(pattern);
      if (!normalizedPattern) return false;
      const regex = new RegExp(`\\b${escapeRegExp(normalizedPattern)}\\b`, 'i');
      return regex.test(normalized);
    });

    if (found) {
      matched.push(pv.id);
    }
  }

  return matched;
}

export interface UsePhrasalVerbMatcherOptions {
  targetPhrasalVerbs: readonly PhrasalVerb[];
  lang?: string;
}

export interface UsePhrasalVerbMatcherResult {
  isSupported: boolean;
  isListening: boolean;
  transcript: string;
  finalTranscript: string;
  interimTranscript: string;
  detectedIds: string[];
  manualCheckedIds: string[];
  matchedIds: string[];
  maxSilenceSec: number;
  error: string | null;
  startListening: () => void;
  stopListening: () => void;
  reset: () => void;
  toggleManualCheck: (phrasalVerbId: string) => void;
}

export function usePhrasalVerbMatcher({
  targetPhrasalVerbs,
  lang = 'en-US',
}: UsePhrasalVerbMatcherOptions): UsePhrasalVerbMatcherResult {
  const isSupported = getSpeechRecognitionConstructor() !== null;

  const [isListening, setIsListening] = useState<boolean>(false);
  const [finalTranscript, setFinalTranscript] = useState<string>('');
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [manualCheckedIds, setManualCheckedIds] = useState<string[]>([]);
  const [maxSilenceSec, setMaxSilenceSec] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldListenRef = useRef<boolean>(false);
  const lastSpeechAtRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const transcript = useMemo(() => {
    return [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
  }, [finalTranscript, interimTranscript]);

  const detectedIds = useMemo(
    () => detectPhrasalVerbIds(transcript, targetPhrasalVerbs),
    [transcript, targetPhrasalVerbs],
  );

  const matchedIds = useMemo(() => {
    const merged = new Set<string>([...detectedIds, ...manualCheckedIds]);
    return Array.from(merged);
  }, [detectedIds, manualCheckedIds]);

  const stopInstanceSafely = useCallback((abort = false) => {
    const instance = recognitionRef.current;
    if (!instance) return;

    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;

    try {
      if (abort) {
        instance.abort();
      } else {
        instance.stop();
      }
    } catch {
      // 브라우저 구현에 따라 이미 종료된 인스턴스 호출 시 예외 발생 가능 — 조용히 무시
    }
    recognitionRef.current = null;
  }, []);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    stopInstanceSafely(false);
    if (isMountedRef.current) {
      setIsListening(false);
      setInterimTranscript('');
    }
  }, [stopInstanceSafely]);

  const startListening = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    // 미지원 브라우저는 에러로 중단하지 않고 수동 체크 모드로 조용히 유지
    if (!SpeechRecognitionCtor) {
      return;
    }

    stopInstanceSafely(true);

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognitionRef.current = recognition;
    shouldListenRef.current = true;
    lastSpeechAtRef.current = Date.now();
    setError(null);

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (!isMountedRef.current) return;

      const now = Date.now();
      if (lastSpeechAtRef.current !== null) {
        const gapSec = Number(((now - lastSpeechAtRef.current) / 1000).toFixed(1));
        setMaxSilenceSec((prev) => (gapSec > prev ? gapSec : prev));
      }
      lastSpeechAtRef.current = now;

      let appendedFinal = '';
      let currentInterim = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript?.trim() ?? '';
        if (!text) continue;

        if (result.isFinal) {
          appendedFinal += `${text} `;
        } else {
          currentInterim += `${text} `;
        }
      }

      if (appendedFinal.trim()) {
        setFinalTranscript((prev) =>
          [prev, appendedFinal.trim()].filter(Boolean).join(' '),
        );
      }
      setInterimTranscript(currentInterim.trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (!isMountedRef.current) return;

      // 무음(no-speech)이나 중단(aborted)은 치명적 오류가 아니므로 조용히 처리
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }

      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        shouldListenRef.current = false;
        setError('음성 인식 권한이 허용되지 않아 수동 체크 모드로 동작합니다.');
        setIsListening(false);
        return;
      }

      setError(`음성 인식 보조 기능이 일시 중지되었습니다. (${event.error})`);
    };

    recognition.onend = () => {
      if (!isMountedRef.current) return;

      if (shouldListenRef.current && recognitionRef.current === recognition) {
        try {
          recognition.start();
          return;
        } catch {
          // 재시작 불가 시 조용히 종료
        }
      }

      setIsListening(false);
      setInterimTranscript('');
    };

    try {
      recognition.start();
      setIsListening(true);
    } catch {
      shouldListenRef.current = false;
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [lang, stopInstanceSafely]);

  const reset = useCallback(() => {
    shouldListenRef.current = false;
    stopInstanceSafely(true);
    lastSpeechAtRef.current = null;

    if (!isMountedRef.current) return;
    setIsListening(false);
    setFinalTranscript('');
    setInterimTranscript('');
    setManualCheckedIds([]);
    setMaxSilenceSec(0);
    setError(null);
  }, [stopInstanceSafely]);

  const toggleManualCheck = useCallback((phrasalVerbId: string) => {
    setManualCheckedIds((prev) =>
      prev.includes(phrasalVerbId)
        ? prev.filter((id) => id !== phrasalVerbId)
        : [...prev, phrasalVerbId],
    );
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      shouldListenRef.current = false;
      stopInstanceSafely(true);
    };
  }, [stopInstanceSafely]);

  return {
    isSupported,
    isListening,
    transcript,
    finalTranscript,
    interimTranscript,
    detectedIds,
    manualCheckedIds,
    matchedIds,
    maxSilenceSec,
    error,
    startListening,
    stopListening,
    reset,
    toggleManualCheck,
  };
}
