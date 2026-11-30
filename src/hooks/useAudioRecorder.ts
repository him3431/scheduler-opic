import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderStatus =
  | 'idle'
  | 'requesting'
  | 'recording'
  | 'stopped'
  | 'error';

const MIME_TYPE_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
] as const;

export function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') {
    return '';
  }

  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }

  for (const candidate of MIME_TYPE_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }

  return '';
}

function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  );
}

function resolveRecorderErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return '마이크 권한이 거부되었습니다. 브라우저 주소창의 권한 설정에서 마이크 사용을 허용해 주세요.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return '사용 가능한 마이크 장치를 찾을 수 없습니다. 마이크 연결 상태를 확인해 주세요.';
      case 'NotReadableError':
      case 'TrackStartError':
        return '다른 프로그램에서 마이크를 사용 중이거나 장치에 접근할 수 없습니다.';
      case 'SecurityError':
        return '보안 연결(HTTPS 또는 localhost) 환경에서만 마이크 녹음을 사용할 수 있습니다.';
      default:
        return `마이크 녹음을 시작할 수 없습니다. (${err.name})`;
    }
  }

  if (err instanceof Error && err.message) {
    return `녹음 중 오류가 발생했습니다: ${err.message}`;
  }

  return '녹음 중 알 수 없는 오류가 발생했습니다.';
}

export interface UseAudioRecorderResult {
  status: RecorderStatus;
  isSupported: boolean;
  isRecording: boolean;
  audioBlob: Blob | null;
  audioUrl: string | null;
  mimeType: string;
  error: string | null;
  startRecording: () => Promise<boolean>;
  stopRecording: () => void;
  resetRecording: () => void;
}

export function useAudioRecorder(): UseAudioRecorderResult {
  const isSupported = isAudioRecordingSupported();

  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>(() =>
    selectSupportedAudioMimeType(),
  );
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isRequestingRef = useRef<boolean>(false);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    if (sentinel) {
      wakeLockRef.current = null;
      sentinel.release().catch(() => {
        // 이미 해제된 경우 무시
      });
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator) ||
      !navigator.wakeLock?.request
    ) {
      return;
    }
    try {
      releaseWakeLock();
      wakeLockRef.current = await navigator.wakeLock.request('screen');
    } catch {
      // 배터리 절약 모드 등 미지원 환경에서는 조용히 무시
    }
  }, [releaseWakeLock]);

  const releaseStream = useCallback(() => {
    releaseWakeLock();
    const stream = mediaStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }, [releaseWakeLock]);

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const detachAndStopRecorder = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    recorder.ondataavailable = null;
    recorder.onstop = null;
    recorder.onerror = null;

    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // 이미 중지된 상태라면 무시
      }
    }
    mediaRecorderRef.current = null;
  }, []);

  const resetRecording = useCallback(() => {
    detachAndStopRecorder();
    releaseStream();
    revokeAudioUrl();
    chunksRef.current = [];

    if (!isMountedRef.current) return;
    setAudioBlob(null);
    setAudioUrl(null);
    setError(null);
    setStatus('idle');
  }, [detachAndStopRecorder, releaseStream, revokeAudioUrl]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (isRequestingRef.current) {
      return false;
    }

    if (!isAudioRecordingSupported()) {
      setError(
        '현재 브라우저는 오디오 녹음(MediaRecorder)을 지원하지 않습니다. 최신 Chrome, Edge, Safari 브라우저를 사용해 주세요.',
      );
      setStatus('error');
      return false;
    }

    isRequestingRef.current = true;

    // 이전 녹음 리소스 정리
    detachAndStopRecorder();
    releaseStream();
    revokeAudioUrl();
    chunksRef.current = [];

    setAudioBlob(null);
    setAudioUrl(null);
    setError(null);
    setStatus('requesting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      isRequestingRef.current = false;
      if (!isMountedRef.current) return false;
      setError(resolveRecorderErrorMessage(err));
      setStatus('error');
      return false;
    }

    isRequestingRef.current = false;

    // 권한 요청 대기 중 컴포넌트가 언마운트된 경우 즉시 스트림 해제
    if (!isMountedRef.current) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return false;
    }

    mediaStreamRef.current = stream;

    const preferredMime = selectSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch (err) {
      releaseStream();
      setError(resolveRecorderErrorMessage(err));
      setStatus('error');
      return false;
    }

    const resolvedMime = recorder.mimeType || preferredMime || 'audio/webm';
    setMimeType(resolvedMime);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      releaseStream();
      mediaRecorderRef.current = null;
      if (!isMountedRef.current) return;
      setError('녹음 진행 중 오디오 인코딩 오류가 발생했습니다.');
      setStatus('error');
    };

    recorder.onstop = () => {
      releaseStream();
      mediaRecorderRef.current = null;

      if (!isMountedRef.current) return;

      const finalMime = recorder.mimeType || resolvedMime;
      const blob = new Blob(chunksRef.current, { type: finalMime });
      chunksRef.current = [];

      revokeAudioUrl();
      const nextUrl = URL.createObjectURL(blob);
      audioUrlRef.current = nextUrl;

      setMimeType(finalMime);
      setAudioBlob(blob);
      setAudioUrl(nextUrl);
      setStatus('stopped');
    };

    try {
      recorder.start();
      void acquireWakeLock();
      setStatus('recording');
      return true;
    } catch (err) {
      detachAndStopRecorder();
      releaseStream();
      setError(resolveRecorderErrorMessage(err));
      setStatus('error');
      return false;
    }
  }, [acquireWakeLock, detachAndStopRecorder, releaseStream, revokeAudioUrl]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        releaseStream();
        mediaRecorderRef.current = null;
        if (isMountedRef.current) {
          setStatus('stopped');
        }
      }
    } else {
      releaseStream();
    }
  }, [releaseStream]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      detachAndStopRecorder();
      releaseStream();
      revokeAudioUrl();
    };
  }, [detachAndStopRecorder, releaseStream, revokeAudioUrl]);

  return {
    status,
    isSupported,
    isRecording: status === 'recording',
    audioBlob,
    audioUrl,
    mimeType,
    error,
    startRecording,
    stopRecording,
    resetRecording,
  };
}
