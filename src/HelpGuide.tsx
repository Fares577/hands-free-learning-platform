import { useEffect, useRef } from 'react'
import { COMMAND_REGISTRY } from './voice/commandRegistry'
import './HelpGuide.css'

export default function HelpGuide({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (openerRef.current?.isConnected) openerRef.current.focus({ preventScroll: true })
    }
  }, [])
  return <section className="help-guide" role="dialog" aria-modal="false" aria-labelledby="help-guide-title">
    <header><div><p className="section-kicker">مساعدة سريعة</p><h2 id="help-guide-title">دليل التحكم بدون استخدام اليدين</h2></div><button ref={closeRef} type="button" onClick={onClose} aria-label="إغلاق دليل التحكم">إغلاق</button></header>
    <div className="help-guide-grid">
      <article><h3>الأوامر الصوتية</h3><p>افتح اختبار الصوت ثم فعّله يدويًا. قل أمرًا واحدًا واضحًا، ويمكنك إيقافه بقول «أوقف الاستماع».</p><ul>{COMMAND_REGISTRY.filter(({ action }) => action === 'navigate' || action === 'back' || action === 'help' || action === 'stop-listening').map(({ intent, phrases }) => <li key={intent}><span>{phrases[0]}</span></li>)}</ul></article>
      <article><h3>تتبّع الرأس</h3><p>افتح الاختبار وابدأ الكاميرا يدويًا، ثم عاير جلستك.</p><ul><li>يمين: الوجهة التالية.</li><li>يسار: الوجهة السابقة.</li><li>انتظر اكتمال الثبات، ثم أمل رأسك لأسفل للتأكيد.</li><li>العودة إلى المنتصف تطلق الإيماءة التالية.</li><li>فقدان الوجه يوقف التنقل حتى يعود التتبع ويستقر.</li></ul></article>
      <article><h3>بدائل الوصول والخصوصية</h3><p>يمكن استخدام Tab والأسهم وEnter أو الضغط بالفأرة. أوقف الكاميرا أو الميكروفون من زر الإيقاف الظاهر.</p><p>لا يحفظ التطبيق تسجيلات أو يرسلها. قد تعتمد خدمات التعرف الصوتي على المتصفح أو جهات خارجية، وقد تحتاج اتصالًا بالإنترنت.</p></article>
    </div>
  </section>
}
