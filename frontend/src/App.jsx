import React, { useState, useEffect, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import ukLocale from '@fullcalendar/core/locales/uk';
import api from './api';

import ClockPicker from './components/ClockPicker';
import FreeRoomsFinder from './components/FreeRoomsFinder';

function App() {
  // Стан для теми та навігації
  const [theme, setTheme] = useState('dark');
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'schedule' | 'free' | 'booking'

  // Календар Ref та стан режимів (День / Тиждень / Місяць)
  const calendarRef = useRef(null);
  const [calendarView, setCalendarView] = useState('timeGridWeek');
  const [calendarTitle, setCalendarTitle] = useState('');

  // Стан для даних API
  const [resources, setResources] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedResource, setSelectedResource] = useState('');
  const [scheduleFilterResource, setScheduleFilterResource] = useState('all');
  const [selectedEventModal, setSelectedEventModal] = useState(null);
  const [emailCopied, setEmailCopied] = useState(false);

  // Стан синхронізації
  const [lastSyncTime, setLastSyncTime] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLiveSyncActive, setIsLiveSyncActive] = useState(true);

  // Поля форми бронювання з новим інтерфейсом годинника та дати
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState('');
  const [teacher, setTeacher] = useState('');

  // Аудит колізій по всій базі даних
  const [auditResult, setAuditResult] = useState(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditOnlyFuture, setAuditOnlyFuture] = useState(false);
  const [bookingDate, setBookingDate] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const [bookingStartTime, setBookingStartTime] = useState('08:30');
  const [bookingEndTime, setBookingEndTime] = useState('10:05');

  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Синхронізація теми з документом
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Зміна title вкладки
  useEffect(() => {
    const titles = {
      home: 'Корпус — Головна сторінка',
      schedule: 'Корпус — Розклад для всього корпусу',
      free: 'Корпус — Вільні аудиторії прямо зараз',
      booking: 'Корпус — Бронювання аудиторії',
    };
    document.title = titles[activeTab] || 'Корпус — Розклад та Бронювання';
  }, [activeTab]);

  // Завантаження ресурсів та бронювань + Live Sync
  useEffect(() => {
    fetchResources();
    fetchBookings(false);

    // Автоматичне періодичне опитування (кожні 2.5 секунди)
    const interval = setInterval(() => {
      if (isLiveSyncActive) {
        fetchBookings(true);
      }
    }, 2500);

    const handleFocus = () => {
      fetchBookings(true);
      fetchResources();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchBookings(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isLiveSyncActive]);

  const fetchResources = async () => {
    try {
      const response = await api.get('/resources/');
      setResources(response.data);
      if (response.data.length > 0 && !selectedResource) {
        setSelectedResource(response.data[0].id);
      }
    } catch (err) {
      console.error('Помилка завантаження ресурсів:', err);
    }
  };

  const fetchBookings = async (isSilent = false) => {
    if (!isSilent) setIsSyncing(true);
    try {
      const response = await api.get('/bookings/');
      setBookings(response.data);
      setLastSyncTime(new Date());
    } catch (err) {
      if (!isSilent) {
        console.error('Помилка завантаження бронювань:', err);
        setError('Не вдалося завантажити розклад з сервера.');
      }
    } finally {
      if (!isSilent) setIsSyncing(false);
    }
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    await Promise.all([fetchResources(), fetchBookings(false)]);
    setIsSyncing(false);
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!selectedResource) {
      setError('Будь ласка, виберіть аудиторію або ресурс.');
      return;
    }

    const startDateTime = `${bookingDate}T${bookingStartTime}:00`;
    const endDateTime = `${bookingDate}T${bookingEndTime}:00`;

    if (new Date(startDateTime) >= new Date(endDateTime)) {
      setError('Час початку повинен бути раніше часу завершення.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post('/bookings/', {
        resource: selectedResource,
        title: title.trim(),
        group: group.trim(),
        teacher: teacher.trim(),
        start_time: startDateTime,
        end_time: endDateTime,
      });

      setSuccess('Бронювання успішно створено! Воно вже синхронізовано з адмінкою.');
      setTitle('');
      await fetchBookings(false);
    } catch (err) {
      if (err.response && err.response.data) {
        const errorData = err.response.data;
        if (typeof errorData === 'object') {
          const errorMsg =
            (errorData.non_field_errors && errorData.non_field_errors.join(' ')) ||
            errorData.__all__?.[0] ||
            errorData.detail ||
            Object.values(errorData)[0];
          setError(Array.isArray(errorMsg) ? errorMsg[0] : errorMsg);
        } else {
          setError('Сталася помилка при бронюванні.');
        }
      } else {
        setError('Не вдалося з’єднатися з сервером. Перевірте, чи запущений бекенд Django.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Перевірка колізій по всій БД (записи з адмінки, імпорту чи зовнішніх API)
  const handleAuditConflicts = async (onlyFuture = auditOnlyFuture) => {
    setIsAuditing(true);
    try {
      const response = await api.get('/bookings/audit/', {
        params: onlyFuture ? { future: 1 } : {},
      });
      setAuditResult(response.data);
    } catch (err) {
      setError('Не вдалося виконати аудит колізій. Перевірте, чи запущений бекенд Django.');
    } finally {
      setIsAuditing(false);
    }
  };

  const conflictBadgeClass = {
    room: 'bg-sky-500/15 text-sky-400 border-sky-500/40',
    group: 'bg-purple-500/15 text-purple-400 border-purple-500/40',
    teacher: 'bg-pink-500/15 text-pink-400 border-pink-500/40',
  };

  const fmtDateTime = (iso) =>
    new Date(iso).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const fmtTime = (iso) =>
    new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

  const handleDeleteBooking = async (id) => {
    if (!window.confirm('Ви впевнені, що хочете видалити це бронювання?')) return;
    try {
      await api.delete(`/bookings/${id}/`);
      setBookings((prev) => prev.filter((b) => b.id !== id));
      await fetchBookings(true);
    } catch (err) {
      alert('Не вдалося видалити бронювання.');
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleViewChange = (viewName) => {
    setCalendarView(viewName);
    if (calendarRef.current) {
      calendarRef.current.getApi().changeView(viewName);
    }
  };

  const handlePrev = () => {
    calendarRef.current?.getApi().prev();
  };

  const handleNext = () => {
    calendarRef.current?.getApi().next();
  };

  const handleToday = () => {
    calendarRef.current?.getApi().today();
  };

  // Виділення слоту в календарі для швидкого бронювання
  const handleDateSelect = (selectInfo) => {
    const start = new Date(selectInfo.startStr);
    const end = new Date(selectInfo.endStr);
    const year = start.getFullYear();
    const month = String(start.getMonth() + 1).padStart(2, '0');
    const day = String(start.getDate()).padStart(2, '0');
    setBookingDate(`${year}-${month}-${day}`);

    const sH = String(start.getHours()).padStart(2, '0');
    const sM = String(start.getMinutes()).padStart(2, '0');
    const eH = String(end.getHours()).padStart(2, '0');
    const eM = String(end.getMinutes()).padStart(2, '0');

    setBookingStartTime(`${sH}:${sM}`);
    setBookingEndTime(`${eH}:${eM}`);

    setActiveTab('booking');
  };

  // Швидке перенаправлення на бронювання конкретної аудиторії
  const handleBookSpecificRoom = (resourceId) => {
    setSelectedResource(resourceId);
    setActiveTab('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEmailClick = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText('alexpobeda38@gmail.com');
    }
    setEmailCopied(true);
    setTimeout(() => setEmailCopied(false), 2200);
  };

  // Фільтрація бронювань для розкладу
  const filteredBookings = bookings.filter((b) => {
    if (scheduleFilterResource === 'all') return true;
    return String(b.resource) === String(scheduleFilterResource);
  });

  // Події для FullCalendar
  const calendarEvents = filteredBookings.map((b) => ({
    id: String(b.id),
    title: b.title,
    start: b.start_time,
    end: b.end_time,
    extendedProps: {
      booking: b,
    },
  }));

  // Компактний вміст картки пари: час, назва, аудиторія, група — без накладання тексту
  const shortRoomName = (name = '') => name.replace(/\s*\(?Драгоманова,?\s*50\)?/i, '').replace(/,\s*$/, '').trim();

  const renderEventContent = (eventInfo) => {
    const b = eventInfo.event.extendedProps.booking || {};
    const isMonth = eventInfo.view.type === 'dayGridMonth';
    const meta = [shortRoomName(b.resource_name), b.group].filter(Boolean).join(' • ');
    const tooltip = [
      b.title,
      `${eventInfo.timeText}`,
      b.resource_name && `🏛️ ${b.resource_name}`,
      b.group && `👥 ${b.group}`,
      b.teacher && `👤 ${b.teacher}`,
    ].filter(Boolean).join('\n');

    if (isMonth) {
      return (
        <div className="fc-pair fc-pair--month" title={tooltip}>
          <span className="fc-pair__time">{eventInfo.timeText}</span>
          <span className="fc-pair__title">{b.title}</span>
        </div>
      );
    }
    return (
      <div className="fc-pair" title={tooltip}>
        <div className="fc-pair__time">{eventInfo.timeText}</div>
        <div className="fc-pair__title">{b.title}</div>
        {meta && <div className="fc-pair__meta">{meta}</div>}
      </div>
    );
  };

  const handleEventClick = (clickInfo) => {
    const booking = clickInfo.event.extendedProps.booking;
    if (booking) {
      setSelectedEventModal(booking);
    }
  };

  // Стилі
  const isDark = theme === 'dark';
  const bgClass = isDark ? 'bg-[#0b1120] text-[#f8fafc]' : 'bg-[#f8fafc] text-[#0f172a]';
  const cardClass = isDark ? 'bg-[#131c31] border-[#1e293b]' : 'bg-white border-[#e2e8f0]';
  const textMutedClass = isDark ? 'text-[#94a3b8]' : 'text-[#64748b]';
  const accentColor = isDark ? '#38bdf8' : '#0284c7';

  const selectedResourceObj = resources.find((r) => String(r.id) === String(selectedResource));

  return (
    <div className={`min-h-screen flex flex-col justify-between font-sans transition-colors duration-200 ${bgClass}`}>
      
      {/* Шапка сайту (Header) */}
      <header className={`w-full border-b ${cardClass} shadow-sm sticky top-0 z-50 backdrop-blur-md bg-opacity-95`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setActiveTab('home')}>
            <div className="w-10 h-10 rounded-xl bg-[#0284c7] flex items-center justify-center text-white font-bold text-xl shadow-md">
              ⚡
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight">КорпусSync</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-sky-400 font-medium px-2 py-0.5 rounded-full bg-sky-500/10">
                ФЕКТ • Драгоманова, 50
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center space-x-7 text-sm font-medium">
            <button 
              onClick={() => setActiveTab('home')} 
              className={`transition-colors hover:opacity-80 ${activeTab === 'home' ? 'font-bold' : textMutedClass}`}
              style={{ color: activeTab === 'home' ? accentColor : undefined }}
            >
              Головна
            </button>
            <button 
              onClick={() => setActiveTab('schedule')} 
              className={`transition-colors hover:opacity-80 flex items-center gap-1.5 ${activeTab === 'schedule' ? 'font-bold' : textMutedClass}`}
              style={{ color: activeTab === 'schedule' ? accentColor : undefined }}
            >
              Розклад
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-400">
                {bookings.length}
              </span>
            </button>
            <button 
              onClick={() => setActiveTab('free')} 
              className={`transition-colors hover:opacity-80 flex items-center gap-1.5 ${activeTab === 'free' ? 'font-bold' : textMutedClass}`}
              style={{ color: activeTab === 'free' ? accentColor : undefined }}
            >
              🟢 Вільні зараз
            </button>
            <button 
              onClick={() => setActiveTab('booking')} 
              className={`transition-colors hover:opacity-80 ${activeTab === 'booking' ? 'font-bold' : textMutedClass}`}
              style={{ color: activeTab === 'booking' ? accentColor : undefined }}
            >
              Бронювання
            </button>
          </nav>

          <div className="flex items-center space-x-3">
            {/* Live Sync індикатор */}
            <div 
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs"
              style={{ borderColor: isDark ? '#1e293b' : '#e2e8f0' }}
              title="Автоматична двостороння синхронізація з адмінкою"
            >
              <span className={`w-2 h-2 rounded-full ${isSyncing ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`}></span>
              <span className={textMutedClass}>
                {isSyncing ? 'Синхронізація...' : 'Live Sync'}
              </span>
              <button 
                onClick={handleManualSync} 
                className="hover:rotate-180 transition-transform duration-300 ml-1 text-sky-400" 
                title="Оновити вручну"
              >
                🔄
              </button>
            </div>

            {/* Посилання на Django Admin */}
            <a 
              href="http://127.0.0.1:8000/admin/" 
              target="_blank" 
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium hover:border-sky-400 transition-colors"
              style={{ borderColor: isDark ? '#1e293b' : '#e2e8f0' }}
              title="Відкрити панель адміністратора Django"
            >
              🔐 Адмінка
            </a>

            {/* Перемикач тем */}
            <button 
              onClick={toggleTheme} 
              className={`p-2 rounded-lg ${cardClass} border text-lg hover:scale-105 transition-transform`} 
              title="Змінити тему"
            >
              {isDark ? '🌙' : '☀️'}
            </button>
          </div>
        </div>

        {/* Мобільна навігація */}
        <div className={`lg:hidden flex justify-around py-2.5 border-t ${cardClass} text-xs font-medium`}>
          <button onClick={() => setActiveTab('home')} style={{ color: activeTab === 'home' ? accentColor : undefined }}>Головна</button>
          <button onClick={() => setActiveTab('schedule')} style={{ color: activeTab === 'schedule' ? accentColor : undefined }}>Розклад</button>
          <button onClick={() => setActiveTab('free')} style={{ color: activeTab === 'free' ? accentColor : undefined }}>Вільні</button>
          <button onClick={() => setActiveTab('booking')} style={{ color: activeTab === 'booking' ? accentColor : undefined }}>Бронювання</button>
        </div>
      </header>

      {/* Основний вміст */}
      <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7">
        
        {/* Банери помилки / успіху */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-2xl mb-6 flex items-start justify-between shadow-sm">
            <div className="flex items-center gap-3">
              <span className="text-xl">⚠️</span>
              <div>
                <strong className="block font-semibold">Помилка</strong>
                <span className="text-sm">{error}</span>
              </div>
            </div>
            <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200">✕</button>
          </div>
        )}

        {success && (
          <div className="bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 p-4 rounded-2xl mb-6 flex items-start justify-between shadow-sm">
            <div className="flex items-center gap-3">
              <span className="text-xl">✅</span>
              <div>
                <strong className="block font-semibold">Успішно!</strong>
                <span className="text-sm">{success}</span>
              </div>
            </div>
            <button onClick={() => setSuccess(null)} className="text-emerald-400 hover:text-emerald-200">✕</button>
          </div>
        )}

        {/* СТОРІНКА 1: Головна */}
        {activeTab === 'home' && (
          <section className="space-y-8">
            <div className={`${cardClass} p-8 sm:p-12 rounded-3xl border shadow-sm text-center md:text-left flex flex-col md:flex-row items-center justify-between gap-8`}>
              <div className="space-y-4 max-w-2xl">
                <div className="flex flex-wrap gap-2 items-center justify-center md:justify-start">
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-[#38bdf8]/10 text-[#38bdf8]">
                    ФЕКТ • вул. Драгоманова, 50 • ЛНУ ім. Івана Франка
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                    Live Sync активний
                  </span>
                </div>
                <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
                  Плануй розклад без колізій та конфліктів
                </h1>
                <p className={`${textMutedClass} text-base sm:text-lg`}>
                  Сучасна система автоматичного керування аудиторіями, лабораторіями та кімнатами Факультету електроніки та комп'ютерних технологій (вул. Драгоманова, 50, ЛНУ ім. Івана Франка).
                </p>
                <div className="pt-2 flex flex-wrap gap-3 justify-center md:justify-start">
                  <button 
                    onClick={() => setActiveTab('schedule')} 
                    className="px-5 py-2.5 rounded-xl text-white font-semibold shadow-lg hover:opacity-90 transition-opacity text-sm"
                    style={{ backgroundColor: accentColor }}
                  >
                    📅 Розклад ({bookings.length})
                  </button>
                  <button 
                    onClick={() => setActiveTab('free')} 
                    className={`px-5 py-2.5 rounded-xl ${cardClass} border font-semibold hover:border-emerald-500 transition-colors text-sm text-emerald-400`}
                  >
                    🟢 Вільні зараз
                  </button>
                  <button 
                    onClick={() => setActiveTab('booking')} 
                    className={`px-5 py-2.5 rounded-xl ${cardClass} border font-semibold hover:border-sky-500 transition-colors text-sm text-sky-400`}
                  >
                    ✍️ Забронювати пару
                  </button>
                </div>
              </div>
              <div className="w-full md:w-96 h-64 rounded-3xl bg-gradient-to-br from-[#0284c7] to-purple-600 opacity-25 flex items-center justify-center text-7xl shadow-inner">
                🏛️
              </div>
            </div>

            {/* Карточки швидкого доступу */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div 
                onClick={() => setActiveTab('schedule')}
                className={`${cardClass} p-6 rounded-2xl border cursor-pointer hover:border-sky-500/50 transition-all group`}
              >
                <div className="text-2xl font-bold text-sky-400 group-hover:scale-105 transition-transform inline-block">
                  📅 Розклад корпусу
                </div>
                <div className={`text-sm font-semibold mt-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                  Усі {resources.length} аудиторій онлайн
                </div>
                <p className={`text-xs ${textMutedClass} mt-2`}>
                  Чистий календар за днями, тижнями чи місяцями з автоматичним оновленням.
                </p>
              </div>

              <div 
                onClick={() => setActiveTab('free')}
                className={`${cardClass} p-6 rounded-2xl border cursor-pointer hover:border-emerald-500/50 transition-all group`}
              >
                <div className="text-2xl font-bold text-emerald-400 group-hover:scale-105 transition-transform inline-block">
                  🟢 Quick Finder
                </div>
                <div className={`text-sm font-semibold mt-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                  Пошук вільних приміщень
                </div>
                <p className={`text-xs ${textMutedClass} mt-2`}>
                  Миттєвий фільтр вільних аудиторій з таймером до наступної пари.
                </p>
              </div>

              <div 
                onClick={() => setActiveTab('booking')}
                className={`${cardClass} p-6 rounded-2xl border cursor-pointer hover:border-purple-500/50 transition-all group`}
              >
                <div className="text-2xl font-bold text-purple-400 group-hover:scale-105 transition-transform inline-block">
                  ⏱️ Годинник & Пари
                </div>
                <div className={`text-sm font-semibold mt-1 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                  Зручне бронювання
                </div>
                <p className={`text-xs ${textMutedClass} mt-2`}>
                  Вибір пари в 1 клік (08:30–10:05 тощо) та електронний барабан часу.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* СТОРІНКА 2: Розклад */}
        {activeTab === 'schedule' && (
          <section className="space-y-4 max-w-7xl mx-auto">
            {/* Мінімалістична панель управління */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-1 pb-2">
              
              {/* Навігація по датах */}
              <div className="flex items-center gap-2">
                <div className={`inline-flex items-center rounded-xl border p-0.5 shadow-sm ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}>
                  <button
                    onClick={handlePrev}
                    className={`p-1.5 rounded-lg transition-colors ${
                      isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                    }`}
                    title="Попередній період"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <button
                    onClick={handleToday}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      isDark ? 'text-slate-300 hover:text-white hover:bg-slate-800' : 'text-slate-700 hover:text-slate-900 hover:bg-white'
                    }`}
                  >
                    Сьогодні
                  </button>
                  <button
                    onClick={handleNext}
                    className={`p-1.5 rounded-lg transition-colors ${
                      isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                    }`}
                    title="Наступний період"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>

                <h2 className="text-base sm:text-lg font-semibold tracking-tight capitalize ml-1">
                  {calendarTitle}
                </h2>
              </div>

              {/* Права частина: Перемикач режимів День / Тиждень / Місяць + Фільтр аудиторій */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                
                {/* Мінімалістичний фільтр аудиторій */}
                <div className="relative">
                  <select
                    value={scheduleFilterResource}
                    onChange={(e) => setScheduleFilterResource(e.target.value)}
                    className={`text-xs py-1.5 pl-3 pr-8 rounded-xl border focus:outline-none focus:border-sky-500 appearance-none cursor-pointer transition-colors ${
                      isDark 
                        ? 'bg-slate-900/60 border-slate-800 text-slate-300' 
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    <option value="all">Всі аудиторії ({resources.length})</option>
                    {resources.map((res) => (
                      <option key={res.id} value={res.id}>
                        {res.name}
                      </option>
                    ))}
                  </select>
                  <span className={`absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[10px] ${textMutedClass}`}>
                    ▼
                  </span>
                </div>

                {/* ПЕРЕМИКАННЯ РЕЖИМІВ: День, Тиждень, Місяць */}
                <div className={`inline-flex p-0.5 rounded-xl border shadow-sm ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}>
                  <button
                    onClick={() => handleViewChange('timeGridDay')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      calendarView === 'timeGridDay'
                        ? 'bg-sky-500 text-white shadow-sm'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    День
                  </button>
                  <button
                    onClick={() => handleViewChange('timeGridWeek')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      calendarView === 'timeGridWeek'
                        ? 'bg-sky-500 text-white shadow-sm'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Тиждень
                  </button>
                  <button
                    onClick={() => handleViewChange('dayGridMonth')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      calendarView === 'dayGridMonth'
                        ? 'bg-sky-500 text-white shadow-sm'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Місяць
                  </button>
                </div>

                <button
                  onClick={() => handleAuditConflicts()}
                  disabled={isAuditing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/50 bg-amber-500/10 text-amber-400 text-xs font-medium hover:bg-amber-500/20 transition-colors shadow-sm disabled:opacity-50"
                  title="Перевірити всю базу даних на колізії аудиторій, груп і викладачів"
                >
                  <span>{isAuditing ? '⏳' : '🔍'}</span>
                  <span>{isAuditing ? 'Перевірка...' : 'Перевірити колізії'}</span>
                </button>

                <button
                  onClick={() => setActiveTab('booking')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-medium hover:bg-sky-400 transition-colors shadow-sm ml-auto sm:ml-0"
                >
                  <span>+</span>
                  <span>Забронювати</span>
                </button>
              </div>
            </div>

            {/* Чисте, мінімалістичне полотно календаря */}
            <div className={`rounded-2xl border p-2 sm:p-4 shadow-sm transition-colors ${
              isDark ? 'bg-slate-900/40 border-slate-800/80' : 'bg-white border-slate-200'
            }`}>
              <FullCalendar
                ref={calendarRef}
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                locales={[ukLocale]}
                locale="uk"
                initialView={calendarView}
                headerToolbar={false}
                datesSet={(dateInfo) => {
                  setCalendarTitle(dateInfo.view.title);
                }}
                events={calendarEvents}
                eventClick={handleEventClick}
                eventContent={renderEventContent}
                slotEventOverlap={false}
                eventMaxStack={3}
                dayMaxEvents={3}
                moreLinkText={(n) => `+ ще ${n}`}
                eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
                selectable={true}
                select={handleDateSelect}
                height="680px"
                slotMinTime="08:00:00"
                slotMaxTime="21:10:00"
                allDaySlot={false}
                nowIndicator={true}
                slotDuration="00:30:00"
                slotLabelInterval="01:00:00"
                slotLabelFormat={{
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                }}
                dayHeaderFormat={{
                  weekday: 'short',
                  day: 'numeric',
                  omitCommas: true,
                }}
              />
            </div>
          </section>
        )}

        {/* СТОРІНКА 3: Вільні аудиторії прямо зараз */}
        {activeTab === 'free' && (
          <FreeRoomsFinder
            resources={resources}
            bookings={bookings}
            onBookRoom={handleBookSpecificRoom}
            isDark={isDark}
          />
        )}

        {/* СТОРІНКА 4: Бронювання з електронним годинником та парами ЛНУ */}
        {activeTab === 'booking' && (
          <section className="max-w-3xl mx-auto space-y-6">
            <div className="text-center space-y-1">
              <h2 className="text-3xl font-bold tracking-tight">Бронювання аудиторії</h2>
              <p className={`text-sm ${textMutedClass}`}>
                Факультет електроніки та комп'ютерних технологій (вул. Драгоманова, 50) • ЛНУ ім. Івана Франка
              </p>
            </div>

            <div className={`${cardClass} p-6 sm:p-8 rounded-3xl border shadow-sm`}>
              <form onSubmit={handleCreateBooking} className="space-y-6">
                
                {/* Вибір аудиторії */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-sky-400 mb-2">
                    🏛️ Виберіть аудиторію / приміщення
                  </label>
                  <select 
                    value={selectedResource} 
                    onChange={(e) => setSelectedResource(e.target.value)}
                    required
                    className={`w-full p-3 rounded-2xl ${cardClass} border focus:outline-none focus:border-sky-400 text-sm`}
                  >
                    {resources.map((res) => (
                      <option key={res.id} value={res.id}>
                        {res.name}
                      </option>
                    ))}
                  </select>

                  {selectedResourceObj && selectedResourceObj.description && (
                    <p className={`text-xs ${textMutedClass} mt-2 bg-sky-500/5 p-2.5 rounded-xl border border-sky-500/20`}>
                      ℹ️ {selectedResourceObj.description}
                    </p>
                  )}
                </div>

                {/* Назва події */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-sky-400 mb-2">
                    📝 Назва події / Завдання / Лекції
                  </label>
                  <input 
                    type="text" 
                    value={title} 
                    onChange={(e) => setTitle(e.target.value)} 
                    required 
                    placeholder="Наприклад: Лекція з баз даних (доц. Петренко)"
                    className={`w-full p-3 rounded-2xl ${cardClass} border focus:outline-none focus:border-sky-400 text-sm`}
                  />
                </div>

                {/* Група та викладач — для перевірки колізій */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-purple-400 mb-2">
                      👥 Група(и)
                    </label>
                    <input
                      type="text"
                      value={group}
                      onChange={(e) => setGroup(e.target.value)}
                      placeholder="ФЕС-21 або ФЕС-21, ФЕС-22"
                      className={`w-full p-3 rounded-2xl ${cardClass} border focus:outline-none focus:border-purple-400 text-sm`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-pink-400 mb-2">
                      👤 Викладач(і)
                    </label>
                    <input
                      type="text"
                      value={teacher}
                      onChange={(e) => setTeacher(e.target.value)}
                      placeholder="Петренко О.І."
                      className={`w-full p-3 rounded-2xl ${cardClass} border focus:outline-none focus:border-pink-400 text-sm`}
                    />
                  </div>
                  <p className={`sm:col-span-2 text-xs ${textMutedClass} -mt-2`}>
                    Система не дозволить поставити одну групу або одного викладача на дві пари одночасно. Кілька значень — через кому.
                  </p>
                </div>

                {/* КРАСИВИЙ ГОДИННИК ТА ПАРИ ЛНУ */}
                <div className="pt-1 border-t border-slate-800/40">
                  <ClockPicker
                    date={bookingDate}
                    onDateChange={setBookingDate}
                    startTime={bookingStartTime}
                    onStartTimeChange={setBookingStartTime}
                    endTime={bookingEndTime}
                    onEndTimeChange={setBookingEndTime}
                    isDark={isDark}
                  />
                </div>

                {/* Кнопка відправки */}
                <div className="pt-2">
                  <button 
                    type="submit" 
                    disabled={isSubmitting}
                    className="w-full py-3.5 rounded-2xl text-white font-semibold shadow-lg hover:opacity-90 transition-opacity disabled:opacity-50 text-sm"
                    style={{ backgroundColor: accentColor }}
                  >
                    {isSubmitting ? 'Збереження...' : 'Підтвердити бронювання'}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}

      </main>

      {/* Модальне вікно аудиту колізій */}
      {auditResult && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={() => setAuditResult(null)}>
          <div
            className={`${cardClass} max-w-3xl w-full max-h-[85vh] flex flex-col rounded-2xl border shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 pb-4 space-y-4 border-b border-slate-700/30">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-xl font-bold">🔍 Аудит колізій розкладу</h3>
                  <p className={`text-xs ${textMutedClass} mt-1`}>
                    Перевірено {auditResult.checked} бронювань • {new Date(auditResult.checked_at).toLocaleTimeString('uk-UA')}
                  </p>
                </div>
                <button onClick={() => setAuditResult(null)} className="text-gray-400 hover:text-white">✕</button>
              </div>

              {auditResult.conflicts_count === 0 ? (
                <div className="bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 p-3 rounded-xl text-sm font-medium">
                  ✅ Колізій не виявлено — розклад узгоджений.
                </div>
              ) : (
                <div className="bg-red-500/10 border border-red-500/40 text-red-400 p-3 rounded-xl text-sm font-medium">
                  ⚠️ Знайдено {auditResult.conflicts_count} колізій, задіяно {auditResult.involved_bookings} бронювань.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`px-2.5 py-1 rounded-full border ${conflictBadgeClass.room}`}>🏛️ Аудиторія: {auditResult.by_type.room}</span>
                <span className={`px-2.5 py-1 rounded-full border ${conflictBadgeClass.group}`}>👥 Група: {auditResult.by_type.group}</span>
                <span className={`px-2.5 py-1 rounded-full border ${conflictBadgeClass.teacher}`}>👤 Викладач: {auditResult.by_type.teacher}</span>
                <label className={`ml-auto flex items-center gap-1.5 cursor-pointer select-none ${textMutedClass}`}>
                  <input
                    type="checkbox"
                    checked={auditOnlyFuture}
                    onChange={(e) => {
                      setAuditOnlyFuture(e.target.checked);
                      handleAuditConflicts(e.target.checked);
                    }}
                  />
                  Лише актуальні
                </label>
                <button
                  onClick={() => handleAuditConflicts()}
                  className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 hover:bg-sky-500/25"
                >
                  {isAuditing ? '⏳' : '🔄'} Повторити
                </button>
              </div>
            </div>

            <div className="p-6 pt-4 overflow-y-auto space-y-3">
              {auditResult.conflicts.map((c, idx) => (
                <div
                  key={`${c.booking_a.id}-${c.booking_b.id}`}
                  className={`rounded-xl border p-3 ${isDark ? 'border-slate-700/60 bg-slate-900/40' : 'border-slate-200 bg-slate-50'}`}
                >
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className={`text-xs font-semibold ${textMutedClass}`}>#{idx + 1}</span>
                    {c.types.map((t, i) => (
                      <span key={t} className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${conflictBadgeClass[t]}`}>
                        {c.types_display[i]}
                      </span>
                    ))}
                    <span className="text-xs text-red-400 font-medium ml-auto">
                      Перетин: {fmtDateTime(c.overlap_start)}–{fmtTime(c.overlap_end)}
                    </span>
                  </div>
                  <div className={`text-[11px] ${textMutedClass} mb-2`}>{c.details.join(' • ')}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[c.booking_a, c.booking_b].map((b) => (
                      <div key={b.id} className={`rounded-lg p-2.5 text-xs ${cardClass} border`}>
                        <div className="font-semibold mb-1">#{b.id} {b.title}</div>
                        <div className={textMutedClass}>🏛️ {b.resource_name}</div>
                        {b.group && <div className={textMutedClass}>👥 {b.group}</div>}
                        {b.teacher && <div className={textMutedClass}>👤 {b.teacher}</div>}
                        <div className={textMutedClass}>⏰ {fmtDateTime(b.start_time)}–{fmtTime(b.end_time)}</div>
                        <div className="flex gap-3 mt-1.5">
                          <a
                            href={`http://127.0.0.1:8000/admin/scheduling/booking/${b.id}/change/`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-400 hover:underline"
                          >
                            ✏️ Редагувати
                          </a>
                          <button
                            onClick={async () => {
                              await handleDeleteBooking(b.id);
                              handleAuditConflicts();
                            }}
                            className="text-red-400 hover:underline"
                          >
                            🗑️ Видалити
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Модальне вікно деталей події */}
      {selectedEventModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className={`${cardClass} max-w-md w-full p-6 rounded-2xl border shadow-2xl space-y-4`}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl font-bold">{selectedEventModal.title}</h3>
              <button onClick={() => setSelectedEventModal(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sky-400">🏛️ Аудиторія:</span>
                <span>{selectedEventModal.resource_name}</span>
              </div>
              {selectedEventModal.group && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-purple-400">👥 Група:</span>
                  <span>{selectedEventModal.group}</span>
                </div>
              )}
              {selectedEventModal.teacher && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-pink-400">👤 Викладач:</span>
                  <span>{selectedEventModal.teacher}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sky-400">⏰ Початок:</span>
                <span>{new Date(selectedEventModal.start_time).toLocaleString('uk-UA')}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sky-400">⌛ Кінець:</span>
                <span>{new Date(selectedEventModal.end_time).toLocaleString('uk-UA')}</span>
              </div>
            </div>

            <div className="pt-4 flex justify-between gap-3">
              <button
                onClick={() => {
                  handleDeleteBooking(selectedEventModal.id);
                  setSelectedEventModal(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs font-semibold"
              >
                Видалити бронювання
              </button>
              <button
                onClick={() => setSelectedEventModal(null)}
                className="px-4 py-2 rounded-lg bg-sky-500 text-white text-xs font-semibold"
              >
                Закрити
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Підвал сайту */}
      <footer className={`w-full border-t ${cardClass} mt-auto py-6 transition-colors duration-200`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-sm">
          <div className="flex flex-col sm:flex-row items-center gap-2 text-center sm:text-left">
            <span className="font-semibold text-sky-400">⚡ КорпусSync</span>
            <span className={`hidden sm:inline ${textMutedClass}`}>•</span>
            <span className={textMutedClass}>
              ФЕКТ, вул. Драгоманова, 50 • ЛНУ ім. Івана Франка &copy; {new Date().getFullYear()}
            </span>
          </div>

          {/* Контактні кнопки */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href="https://mail.google.com/mail/?view=cm&fs=1&to=alexpobeda38@gmail.com"
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleEmailClick}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-medium transition-all duration-200 hover:scale-105 shadow-sm group ${
                isDark
                  ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-sky-500 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-sky-500'
              }`}
              title="Відкрити Gmail або скопіювати адресу"
            >
              <span className={`p-1 rounded-lg transition-colors ${
                emailCopied 
                  ? 'bg-emerald-500/20 text-emerald-400' 
                  : 'bg-sky-500/10 text-sky-400 group-hover:bg-sky-500 group-hover:text-white'
              }`}>
                {emailCopied ? (
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                  </svg>
                )}
              </span>
              <span className={emailCopied ? 'text-emerald-400 font-semibold' : ''}>
                {emailCopied ? 'Скопійовано в буфер!' : 'alexpobeda38@gmail.com'}
              </span>
            </a>

            <a
              href="https://t.me/syouxie"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-medium transition-all duration-200 hover:scale-105 shadow-sm group ${
                isDark
                  ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-sky-400 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400'
              }`}
              title="Зв'язатися в Telegram"
            >
              <span className="p-1 rounded-lg bg-sky-500/10 text-sky-400 group-hover:bg-[#0284c7] group-hover:text-white transition-colors">
                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                  <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.446 1.394c-.14.18-.357.295-.6.295-.002 0-.003 0-.005 0l.213-3.054 5.56-5.022c.24-.213-.054-.334-.373-.121l-6.869 4.326-2.96-.924c-.643-.204-.657-.643.136-.953l11.57-4.458c.538-.196 1.006.128.832.941z"/>
                </svg>
              </span>
              <span>@syouxie</span>
            </a>
          </div>
        </div>
      </footer>

    </div>
  );
}

export default App;
