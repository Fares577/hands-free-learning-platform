import { useState, type ReactNode } from 'react'
import './App.css'

type IconName = 'home' | 'book' | 'calendar' | 'chart' | 'settings' | 'help' | 'bell' | 'search' | 'chevron' | 'play' | 'arrow' | 'clock' | 'check' | 'mic' | 'camera' | 'focus' | 'volume' | 'stop' | 'sparkles' | 'menu'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const paths: Record<IconName, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 3h2"/></>,
    chart: <><path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.8-1l-1.7.7-1.4-2.4L7.1 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.8 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z"/></>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.7 1.2c-.8 1.1-2.3 1.3-2.3 3M12 17h.01"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    play: <><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-4 0h8"/></>,
    camera: <><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></>,
    focus: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/><circle cx="12" cy="12" r="3"/></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12"/></>,
    stop: <><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/></>,
    sparkles: <><path d="m12 3 1.3 5.7L19 10l-5.7 1.3L12 17l-1.3-5.7L5 10l5.7-1.3zM19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  }
  return <svg {...common}>{paths[name]}</svg>
}

const navItems: { label: string; icon: IconName }[] = [
  { label: 'الرئيسية', icon: 'home' }, { label: 'مقرراتي', icon: 'book' }, { label: 'الجدول الدراسي', icon: 'calendar' }, { label: 'تقدمي', icon: 'chart' },
]
const courses = [
  { title: 'أساسيات البرمجة بلغة بايثون', category: 'مهارات رقمية', progress: 68, lessons: '٨ من ١٢ درسًا', tone: 'teal', initials: 'با', next: 'الحلقات التكرارية' },
  { title: 'الرياضيات للصف الثاني', category: 'الرياضيات', progress: 42, lessons: '٥ من ١١ درسًا', tone: 'blue', initials: 'ري', next: 'المعادلات الخطية' },
  { title: 'مهارات اللغة العربية', category: 'اللغة العربية', progress: 85, lessons: '١١ من ١٣ درسًا', tone: 'amber', initials: 'ع', next: 'كتابة الفقرة' },
]

function App() {
  const [activeNav, setActiveNav] = useState('الرئيسية')
  const [voiceFeedback, setVoiceFeedback] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [notice, setNotice] = useState('')

  return (
    <div className="app-shell" dir="rtl">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} aria-label="التنقل الرئيسي">
        <a className="brand" href="#main" aria-label="مساحة تعلّم، الصفحة الرئيسية">
          <span className="brand-mark"><Icon name="book" size={23} /></span>
          <span className="brand-copy"><strong>مساحة تعلّم</strong><small>منصتك، بطريقتك</small></span>
        </a>
        <div className="nav-label">القائمة الرئيسية</div>
        <nav className="primary-nav" aria-label="القائمة الرئيسية">
          {navItems.map((item) => <button key={item.label} className={`nav-item ${activeNav === item.label ? 'active' : ''}`} onClick={() => { setActiveNav(item.label); setMenuOpen(false) }} aria-current={activeNav === item.label ? 'page' : undefined}><Icon name={item.icon} /><span>{item.label}</span>{item.label === 'مقرراتي' && <span className="nav-count">٣</span>}</button>)}
        </nav>
        <div className="nav-label tools-label">أدوات التعلّم</div>
        <nav className="primary-nav" aria-label="أدوات التعلّم">
          <button className="nav-item" onClick={() => setNotice('مركز التحكم بدون استخدام اليدين جاهز للعرض.')}><Icon name="focus" /><span>التحكم بدون استخدام اليدين</span></button>
          <button className="nav-item" onClick={() => setActiveNav('الإعدادات')}><Icon name="settings" /><span>الإعدادات</span></button>
        </nav>
        <div className="sidebar-spacer" />
        <div className="accessibility-card"><span className="access-icon"><Icon name="sparkles" size={18} /></span><div><strong>تعلّم بطريقتك</strong><p>إعدادات وصول تناسبك</p></div><button className="icon-button small" aria-label="فتح إعدادات الوصول" onClick={() => setActiveNav('الإعدادات')}><Icon name="chevron" size={17} /></button></div>
        <button className="nav-item help-link" onClick={() => setNotice('يمكنك التواصل مع فريق الدعم من خلال support@masahat-taallum.example')}><Icon name="help" /><span>المساعدة والدعم</span></button>
        <button className="profile"><span className="avatar">م</span><span className="profile-copy"><strong>مريم أحمد</strong><small>الصف الثاني الثانوي</small></span><span className="profile-more">•••</span></button>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-start"><button className="icon-button mobile-menu" aria-label="فتح القائمة" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button><div className="breadcrumbs"><span>مساحة تعلّم</span><Icon name="chevron" size={15} /><strong>{activeNav}</strong></div></div>
          <div className="topbar-actions"><span className="date-label">الأحد، ٨ نوفمبر ٢٠٢٦</span><button className="icon-button search-button" aria-label="البحث"><Icon name="search" /></button><button className="icon-button notification-button" aria-label="الإشعارات، إشعاران غير مقروءين" onClick={() => setNotice('لديك إشعاران جديدان.') }><Icon name="bell" /><span className="notification-dot" /></button><span className="top-avatar" aria-hidden="true">م</span></div>
        </header>

        <main id="main" className="main-content">
          <section className="welcome-row" aria-labelledby="welcome-title">
            <div><p className="eyebrow">الأحد، ٨ نوفمبر ٢٠٢٦ <span className="eyebrow-dot">•</span> الأسبوع الدراسي السادس</p><h1 id="welcome-title">صباح الخير يا مريم <span className="wave" aria-hidden="true">✦</span></h1><p className="welcome-subtitle">خطوة جديدة نحو هدفك، أنتِ تقومين بعمل رائع. 🌱</p></div>
            <button className="date-pill" onClick={() => setNotice('عرض خطة الأسبوع الدراسي السادس')}><Icon name="calendar" size={18} /><span>خطة هذا الأسبوع</span><Icon name="chevron" size={16} /></button>
          </section>

          {notice && <div className="notice-banner" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="إغلاق التنبيه">×</button></div>}

          <div className="dashboard-grid">
            <div className="dashboard-main">
              <section className="continue-card" aria-labelledby="continue-title">
                <div className="continue-content"><span className="continue-kicker"><Icon name="play" size={16} /> تابعي من حيث وصلتِ</span><h2 id="continue-title">أساسيات البرمجة بلغة بايثون</h2><p>الدرس ٩ <span className="bullet">•</span> الحلقات التكرارية</p><div className="continue-progress"><div className="progress-track"><span style={{ width: '68%' }} /></div><span>٦٨٪</span></div><button className="button-primary" onClick={() => setNotice('تم فتح الدرس: الحلقات التكرارية')}><Icon name="play" size={18} /> متابعة التعلّم</button></div>
                <div className="continue-illustration" aria-hidden="true"><div className="illustration-orbit orbit-one"/><div className="illustration-orbit orbit-two"/><div className="code-window"><span className="window-dots">● ● ●</span><code><i>for</i> درس <b>in</b> رحلتك:<br/><span className="code-indent">تقدّم = تقدّم + ١</span><br/><em>اطبع</em>(&quot;أحسنتِ!&quot;)</code></div><div className="float-star">✳</div><div className="float-check"><Icon name="check" size={19} /></div></div>
              </section>

              <section className="section-block courses-section" aria-labelledby="courses-title"><div className="section-heading"><div><p className="section-kicker">رحلتك التعليمية</p><h2 id="courses-title">مقرراتك الدراسية</h2></div><button className="text-link" onClick={() => setActiveNav('مقرراتي')}>عرض الكل <Icon name="chevron" size={16} /></button></div>
                <div className="course-list">{courses.map((course) => <article className="course-card" key={course.title}><div className={`course-icon ${course.tone}`}>{course.initials}</div><div className="course-info"><div className="course-meta"><span>{course.category}</span><span className="meta-separator">·</span><span>{course.lessons}</span></div><h3>{course.title}</h3><div className="course-progress"><div className="progress-track"><span style={{ width: `${course.progress}%` }} /></div><span>{course.progress}٪</span></div></div><button className="course-open" aria-label={`متابعة مقرر ${course.title}`} onClick={() => setNotice(`تم اختيار مقرر ${course.title}`)}><Icon name="chevron" /></button></article>)}</div>
              </section>

              <section className="section-block bottom-grid"><div className="panel progress-panel"><div className="section-heading compact"><div><p className="section-kicker">إنجازاتك</p><h2>تقدّمك هذا الأسبوع</h2></div><span className="trend-badge">↑ ١٢٪</span></div><div className="weekly-summary"><div><strong>٧٫٥ <small>ساعات</small></strong><span>وقت التعلّم</span></div><div className="summary-divider"/><div><strong>٨ <small>دروس</small></strong><span>دروس مكتملة</span></div><div className="summary-divider"/><div><strong>٤ <small>أيام</small></strong><span>سلسلة التعلّم</span></div></div><div className="chart" role="img" aria-label="مخطط وقت التعلّم اليومي: من السبت إلى الجمعة"><div className="chart-grid"><i/><i/><i/></div>{[{d:'س',h:35},{d:'ح',h:62},{d:'ن',h:44},{d:'ث',h:82},{d:'ر',h:54},{d:'خ',h:70},{d:'ج',h:25}].map((bar,i)=><div className="chart-column" key={i}><span className={i===3?'bar active-bar':'bar'} style={{height:`${bar.h}%`}}/><small>{bar.d}</small></div>)}</div></div>
                <div className="panel quiz-panel"><div className="section-heading compact"><div><p className="section-kicker">استعدّي لها</p><h2>الاختبارات القادمة</h2></div><button className="bare-arrow" aria-label="عرض جميع الاختبارات" onClick={() => setActiveNav('الجدول الدراسي')}><Icon name="chevron" /></button></div><article className="quiz-item"><div className="quiz-date"><strong>١٢</strong><span>نوفمبر</span></div><div className="quiz-info"><h3>اختبار المعادلات الخطية</h3><p>الرياضيات <span>·</span> الخميس، ١٠:٠٠ ص</p></div><span className="quiz-dot"/></article><article className="quiz-item"><div className="quiz-date blue-date"><strong>١٦</strong><span>نوفمبر</span></div><div className="quiz-info"><h3>مراجعة قواعد اللغة</h3><p>اللغة العربية <span>·</span> الاثنين، ١٢:٣٠ م</p></div><span className="quiz-dot blue-dot"/></article></div></section>
            </div>

            <aside className="dashboard-rail" aria-label="معلومات وأدوات مساعدة">
              <section className="control-card" aria-labelledby="control-title"><div className="control-heading"><div className="control-heading-icon"><Icon name="focus" size={20}/></div><div><span className="control-label">إمكانية الوصول</span><h2 id="control-title">التحكم بدون استخدام اليدين</h2></div><span className="live-dot" aria-label="الحالة جاهزة" /></div><p className="control-description">إعدادات التحكم الخاصة بك جاهزة. يمكنك مراجعتها في أي وقت.</p><div className="status-list"><div className="status-row"><span className="status-icon mic-status"><Icon name="mic" size={17}/></span><span className="status-name">التحكم الصوتي</span><span className="status-value"><i/>جاهز</span></div><div className="status-row"><span className="status-icon camera-status"><Icon name="camera" size={17}/></span><span className="status-name">تتبّع الرأس</span><span className="status-value"><i/>متوقف</span></div></div><div className="mode-box"><span>وضع التحكم الحالي</span><strong><span className="mode-icon"><Icon name="focus" size={16}/></span>الأوامر الصوتية</strong></div><div className="focused-box"><span>العنصر المحدد حاليًا</span><strong>متابعة التعلّم</strong></div><div className="voice-setting"><div><span className="setting-icon"><Icon name="volume" size={17}/></span><span>التغذية الراجعة الصوتية</span></div><button type="button" role="switch" aria-checked={voiceFeedback} aria-label="التغذية الراجعة الصوتية" className={`switch ${voiceFeedback?'switch-on':''}`} onClick={() => setVoiceFeedback(!voiceFeedback)}><span /></button></div><button className="control-open" onClick={() => setNotice('مركز التحكم جاهز. الاتصال بالأجهزة غير مفعّل في هذه النسخة.')}><span>فتح مركز التحكم</span><Icon name="arrow" size={17}/></button><div className="control-footer"><button onClick={() => setNotice('تم إيقاف جميع أوضاع التحكم مؤقتًا.')} className="emergency-button"><Icon name="stop" size={17}/> إيقاف طارئ</button><button className="help-button" aria-label="مساعدة مركز التحكم" onClick={() => setNotice('يمكنك استكشاف إعدادات التحكم الصوتي وتتبع الرأس من مركز التحكم.')}><Icon name="help" size={18}/></button></div></section>

              <section className="panel notification-panel" aria-labelledby="notifications-title"><div className="section-heading compact"><div><p className="section-kicker">ابقَي على اطلاع</p><h2 id="notifications-title">آخر الإشعارات</h2></div><button className="notification-count" aria-label="إشعاران جديدان">٢</button></div><article className="notification-item"><span className="notification-icon assignment"><Icon name="book" size={17}/></span><div><h3>درس جديد متاح</h3><p>أُضيف درس «الحلقات التكرارية» إلى مقرر بايثون.</p><time>منذ ٣٠ دقيقة</time></div></article><article className="notification-item"><span className="notification-icon reminder"><Icon name="calendar" size={17}/></span><div><h3>تذكير بموعد اختبار</h3><p>اختبار الرياضيات بعد ٤ أيام. استعدّي!</p><time>أمس، ٤:١٥ م</time></div></article><button className="all-notifications" onClick={() => setNotice('هذه أحدث الإشعارات لديك.')}>عرض كل الإشعارات <Icon name="chevron" size={15}/></button></section>

              <section className="teacher-note"><span className="note-quote">“</span><p>كل خطوة صغيرة تقرّبك من هدف كبير. استمري، أنتِ قادرة!</p><div><span className="teacher-avatar">ن</span><span><strong>أ. نورة</strong><small>معلمتك</small></span><span className="note-leaf">✳</span></div></section>
            </aside>
          </div>
          <footer className="page-footer"><span>© ٢٠٢٦ مساحة تعلّم</span><span>مصمّمة لتعلّم يناسبك <span className="footer-heart">♥</span></span></footer>
        </main>
      </div>
    </div>
  )
}

export default App
