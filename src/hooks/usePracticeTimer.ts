import { useCallback, useEffect, useRef, useState } from 'react';

export type PracticeTargetSeconds = 30 | 60 | 75 | 90;

/** 1단계 통과 기준: 45초 이상 연속 발화 */
export const STAGE1_PASS_SECONDS = 45;

export interface UsePracticeTimerResult {
  targetSeconds: PracticeTargetSeconds;
  elapsedSec: number;
  remainingSec: number;
  progressPercent: number;
  isRunning: boolean;
  isStage1Passed: boolean;
  isTargetReached: boolean;
  setTargetSeconds: (seconds: PracticeTargetSeconds) => void;
  start: () => void;
  pause: () => void;
  stop: () => void;
  reset: () => void;
}

export function usePracticeTimer(
  initialTarget: PracticeTargetSeconds = 60,
): UsePracticeTimerResult {
  const [targetSeconds, setTargetSecondsState] =
    useState<PracticeTargetSeconds>(initialTarget);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const accumulatedMsRef = useRef<number>(0);
  const startedAtRef = useRef<number | null>(null);

  const syncElapsed = useCallback(() => {
    const runningDelta =
      startedAtRef.current !== null ? Date.now() - startedAtRef.current : 0;
    const totalMs = accumulatedMsRef.current + runningDelta;
    setElapsedSec(Math.floor(totalMs / 1000));
  }, []);

  const start = useCallback(() => {
    if (startedAtRef.current !== null) return;
    startedAtRef.current = Date.now();
    setIsRunning(true);
  }, []);

  const pause = useCallback(() => {
    if (startedAtRef.current !== null) {
      accumulatedMsRef.current += Date.now() - startedAtRef.current;
      startedAtRef.current = null;
      syncElapsed();
    }
    setIsRunning(false);
  }, [syncElapsed]);

  const stop = useCallback(() => {
    pause();
  }, [pause]);

  const reset = useCallback(() => {
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    setIsRunning(false);
    setElapsedSec(0);
  }, []);

  const setTargetSeconds = useCallback((seconds: PracticeTargetSeconds) => {
    setTargetSecondsState(seconds);
  }, []);

  useEffect(() => {
    if (!isRunning) return;

    syncElapsed();
    const intervalId = window.setInterval(syncElapsed, 200);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [isRunning, syncElapsed]);

  const remainingSec = Math.max(0, targetSeconds - elapsedSec);
  const progressPercent = Math.min(
    100,
    Math.round((elapsedSec / targetSeconds) * 100),
  );
  const isStage1Passed = elapsedSec >= STAGE1_PASS_SECONDS;
  const isTargetReached = elapsedSec >= targetSeconds;

  return {
    targetSeconds,
    elapsedSec,
    remainingSec,
    progressPercent,
    isRunning,
    isStage1Passed,
    isTargetReached,
    setTargetSeconds,
    start,
    pause,
    stop,
    reset,
  };
}
