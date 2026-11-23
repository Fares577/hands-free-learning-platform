import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { AssistiveControlProvider } from './assistive/AssistiveControlProvider'
import { DEMO_ASSISTIVE_ACTIONS } from './assistive/demoActions'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="explicit-demo-mode">
      <div className="demo-mode-banner" role="status">
        وضع العرض التجريبي دون حساب. المقررات والتقدم بيانات محلية غير مرتبطة بـ Supabase.
        <a href="/">العودة إلى الحسابات</a>
      </div>
      <AssistiveControlProvider role="demo" page="demo.home" actions={DEMO_ASSISTIVE_ACTIONS}>
        <App />
      </AssistiveControlProvider>
    </div>
  </StrictMode>,
)
