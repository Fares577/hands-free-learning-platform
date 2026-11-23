import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// This entrypoint only selects the root app; Fast Refresh does not apply here.
// eslint-disable-next-line react-refresh/only-export-components
const AuthApp = lazy(() => import('./auth/AuthApp'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<main className="app-loading" role="status" aria-live="polite">جارٍ تحميل مساحة التعلّم…</main>}>
      <AuthApp />
    </Suspense>
  </StrictMode>,
)
