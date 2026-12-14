import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import {
  hydratePersistedState,
  syncSnapshotToCacheStorage,
} from './utils/persistenceGuard';

async function bootstrap() {
  // 업데이트·캐시 정리 후에도 IndexedDB <-> localStorage <-> CacheStorage 3중 복구를 우선 완료 (최대 2.5초 대기)
  await Promise.race([
    hydratePersistedState(),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
  ]);

  // 앱이 백그라운드로 전환되거나 닫힐 때 최종 스냅샷을 CacheStorage에 저장
  if (typeof window !== 'undefined') {
    const flushSnapshot = () => {
      void syncSnapshotToCacheStorage();
    };
    window.addEventListener('pagehide', flushSnapshot);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushSnapshot();
      }
    });
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
