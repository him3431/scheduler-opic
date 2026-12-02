import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { hydratePersistedState } from './utils/persistenceGuard';

async function bootstrap() {
  // 업데이트·캐시 정리 후에도 IndexedDB <-> localStorage 간 학습 이력을 우선 복구 (최대 500ms 대기)
  await Promise.race([
    hydratePersistedState(),
    new Promise<void>((resolve) => window.setTimeout(resolve, 500)),
  ]);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
