import React, { useState } from 'react';
import { LNU_PAIRS } from './ClockPicker';

export default function FreeRoomsFinder({
  resources = [],
  bookings = [],
  onBookRoom,
  isDark = true,
}) {
  const [filterType, setFilterType] = useState('all'); // 'all' | 'free-now' | 'busy-now' | 'aud' | 'lab' | 'other'
  const [searchQuery, setSearchQuery] = useState('');

  const now = new Date();

  // Визначення поточної пари ЛНУ за поточним часом
  const currentHourMin = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const currentPair = LNU_PAIRS.find(
    (p) => currentHourMin >= p.start && currentHourMin <= p.end
  );
  const nextPair = LNU_PAIRS.find((p) => p.start > currentHourMin);

  // Обчислення статусу кожної аудиторії
  const enrichedResources = resources.map((res) => {
    const roomBookings = bookings.filter((b) => String(b.resource) === String(res.id));

    // Поточне бронювання
    const current = roomBookings.find((b) => {
      const s = new Date(b.start_time);
      const e = new Date(b.end_time);
      return now >= s && now <= e;
    });

    // Наступне бронювання
    const upcoming = roomBookings
      .filter((b) => new Date(b.start_time) > now)
      .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))[0];

    const isBusy = !!current;

    // Обчислення скільки хвилин ще вільна аудиторія
    let freeMinutes = null;
    let freeUntilStr = 'кінця дня';
    if (!isBusy && upcoming) {
      const diffMs = new Date(upcoming.start_time) - now;
      freeMinutes = Math.max(0, Math.round(diffMs / 60000));
      freeUntilStr = new Date(upcoming.start_time).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    }

    return {
      ...res,
      isBusy,
      currentBooking: current,
      nextBooking: upcoming,
      freeMinutes,
      freeUntilStr,
    };
  });

  // Фільтрація
  const filtered = enrichedResources.filter((r) => {
    // Пошук
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match = r.name.toLowerCase().includes(q) || (r.description && r.description.toLowerCase().includes(q));
      if (!match) return false;
    }

    // Категорії ФЕКТ (вул. Драгоманова, 50)
    const nameLower = r.name.toLowerCase();
    if (filterType === 'all') return true;
    if (filterType === 'free-now') return !r.isBusy;
    if (filterType === 'busy-now') return r.isBusy;
    if (filterType === 'aud') return nameLower.startsWith('аудиторія');
    if (filterType === 'lab') return nameLower.includes('лабораторія') || nameLower.includes('комп');
    if (filterType === 'other') {
      return (
        r.resource_type === 'equipment' ||
        nameLower.includes('коворкінг') ||
        nameLower.includes('конференц') ||
        nameLower.includes('деканат')
      );
    }
    return true;
  });

  const freeCount = enrichedResources.filter((r) => !r.isBusy).length;
  const busyCount = enrichedResources.filter((r) => r.isBusy).length;

  return (
    <div className="space-y-6">
      
      {/* Шапка швидкого пошуку */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">
              Вільні аудиторії прямо зараз
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              🟢 {freeCount} вільно
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/20 text-red-400 border border-red-500/30">
              🔴 {busyCount} зайнято
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Поточний час: {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • 
            {currentPair ? (
              <span className="text-sky-400 font-semibold ml-1">
                🔔 Триває {currentPair.name} ({currentPair.start}–{currentPair.end})
              </span>
            ) : nextPair ? (
              <span className="text-slate-400 ml-1">
                Перерва. Наступна: {nextPair.name} о {nextPair.start}
              </span>
            ) : (
              <span className="text-slate-400 ml-1">Заняття на сьогодні завершено</span>
            )}
          </p>
        </div>

        {/* Поле швидкого текстового пошуку */}
        <div className="w-full md:w-72">
          <input
            type="text"
            placeholder="🔍 Пошук аудиторії чи лабораторії..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={`w-full px-3.5 py-2 rounded-xl text-xs border focus:outline-none focus:border-sky-500 ${
              isDark ? 'bg-slate-900/60 border-slate-800 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
            }`}
          />
        </div>
      </div>

      {/* Панель фільтрів-табів */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `Всі приміщення ФЕКТ (${resources.length})` },
          { id: 'free-now', label: `🟢 Тільки вільні (${freeCount})` },
          { id: 'busy-now', label: `🔴 Зайняті (${busyCount})` },
          { id: 'aud', label: '🎓 Аудиторії' },
          { id: 'lab', label: '💻 Лабораторії' },
          { id: 'other', label: '🏢 Інші кімнати та обладнання' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilterType(f.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
              filterType === f.id
                ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
                : isDark
                ? 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Список аудиторій */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((room) => {
          return (
            <div
              key={room.id}
              className={`p-5 rounded-2xl border transition-all duration-200 flex flex-col justify-between space-y-4 ${
                room.isBusy
                  ? isDark
                    ? 'border-red-500/30 bg-red-500/5 hover:border-red-500/50'
                    : 'border-red-200 bg-red-50/50 hover:border-red-300'
                  : isDark
                  ? 'border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-500/50 shadow-sm'
                  : 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300 shadow-sm'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className={`font-bold text-sm tracking-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    {room.name}
                  </h3>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                    room.isBusy
                      ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  }`}>
                    {room.isBusy ? 'Зайнята' : 'Вільна'}
                  </span>
                </div>

                <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                  {room.description || 'Корпус ФЕКТ на вул. Драгоманова, 50 (ЛНУ ім. Івана Франка)'}
                </p>
              </div>

              {/* Статус зайнятості */}
              <div className="pt-2 border-t border-slate-800/40">
                {room.isBusy ? (
                  <div className="text-xs space-y-1">
                    <div className="text-red-300 font-semibold truncate">
                      ⛔ {room.currentBooking?.title}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Звільниться о {new Date(room.currentBooking?.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs space-y-1">
                    <div className="text-emerald-400 font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span>Вільна прямо зараз</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {room.nextBooking ? (
                        <span>До {room.freeUntilStr} (ще {room.freeMinutes} хв)</span>
                      ) : (
                        <span>Більше занять сьогодні немає</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Кнопка швидкого бронювання */}
              <button
                type="button"
                onClick={() => onBookRoom(room.id)}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold transition-all ${
                  room.isBusy
                    ? 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
                    : 'bg-sky-500 hover:bg-sky-400 text-white shadow-md shadow-sky-500/20'
                }`}
              >
                {room.isBusy ? 'Забронювати на інший час' : '⚡ Забронювати цю аудиторію'}
              </button>
            </div>
          );
        })}
      </div>

    </div>
  );
}
