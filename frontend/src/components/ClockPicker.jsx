import React, { useState, useRef, useEffect } from 'react';

// Офіційний розклад дзвінків ЛНУ ім. Івана Франка
export const LNU_PAIRS = [
  { pair: 1, name: '1 пара', start: '08:30', end: '10:05' },
  { pair: 2, name: '2 пара', start: '10:20', end: '11:55' },
  { pair: 3, name: '3 пара', start: '12:10', end: '13:45' },
  { pair: 4, name: '4 пара', start: '14:00', end: '15:35' },
  { pair: 5, name: '5 пара', start: '15:50', end: '17:25' },
  { pair: 6, name: '6 пара', start: '17:40', end: '19:15' },
  { pair: 7, name: '7 пара', start: '19:30', end: '21:05' },
];

const ITEM_HEIGHT = 38;
const VISIBLE_RADIUS = 2; // Показує 2 цифри зверху і 2 знизу (всього 5 рядків)

function wrapValue(val, min, max) {
  const range = max - min + 1;
  return ((((val - min) % range) + range) % range) + min;
}

/**
 * Інтерактивний барабан цифр з підтримкою перетягування мишею/пальцем,
 * прокрутки колесиком миші та кліку по сусідніх цифрах.
 */
function DigitalWheelColumn({
  value,
  min,
  max,
  onChange,
  label,
  accent = 'sky',
  isDark = true,
}) {
  const containerRef = useRef(null);
  const dragStateRef = useRef({
    isDragging: false,
    startY: 0,
    hasMoved: false,
  });

  const [dragDy, setDragDy] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Блокуємо прокрутку сторінки під час крутіння колесиком на барабані
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const step = e.deltaY > 0 ? 1 : -1;
      onChange(wrapValue(value + step, min, max));
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [value, min, max, onChange]);

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      isDragging: true,
      startY: e.clientY,
      hasMoved: false,
    };
    setIsDragging(true);
    setDragDy(0);
  };

  const handlePointerMove = (e) => {
    if (!dragStateRef.current.isDragging) return;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.abs(dy) > 4) {
      dragStateRef.current.hasMoved = true;
    }
    setDragDy(dy);
  };

  const finishDrag = (e) => {
    if (!dragStateRef.current.isDragging) return;
    const dy = e.clientY - dragStateRef.current.startY;
    const stepDelta = Math.round(-dy / ITEM_HEIGHT);

    if (dragStateRef.current.hasMoved && stepDelta !== 0) {
      onChange(wrapValue(value + stepDelta, min, max));
    }

    dragStateRef.current.isDragging = false;
    setIsDragging(false);
    setDragDy(0);
  };

  // Обчислення плавної позиції під час перетягування
  const exactIndex = value + -dragDy / ITEM_HEIGHT;
  const baseIndex = Math.round(exactIndex);

  const slots = [];
  for (let k = -VISIBLE_RADIUS - 1; k <= VISIBLE_RADIUS + 1; k++) {
    const itemVal = wrapValue(baseIndex + k, min, max);
    const yOffset = (k + baseIndex - exactIndex) * ITEM_HEIGHT;
    const dist = Math.abs(yOffset) / ITEM_HEIGHT;

    if (dist <= VISIBLE_RADIUS + 0.65) {
      const opacity = Math.max(0.14, 1 - dist * 0.42);
      const scale = Math.max(0.72, 1 - dist * 0.13);
      const isCenter = dist < 0.45;
      slots.push({
        key: `${k}-${itemVal}`,
        val: itemVal,
        yOffset,
        opacity,
        scale,
        isCenter,
        slotShift: baseIndex + k - value,
      });
    }
  }

  const accentText =
    accent === 'purple'
      ? isDark
        ? 'text-purple-300'
        : 'text-purple-600'
      : isDark
      ? 'text-sky-300'
      : 'text-sky-600';

  const centerBarClass =
    accent === 'purple'
      ? isDark
        ? 'bg-purple-500/15 border-purple-400/40 shadow-[0_0_16px_rgba(168,85,247,0.18)]'
        : 'bg-purple-500/10 border-purple-400/50'
      : isDark
      ? 'bg-sky-500/15 border-sky-400/40 shadow-[0_0_16px_rgba(56,189,248,0.18)]'
      : 'bg-sky-500/10 border-sky-400/50';

  return (
    <div className="flex flex-col items-center">
      {label && (
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-1.5">
          {label}
        </span>
      )}

      {/* Кнопка вгору (-1) */}
      <button
        type="button"
        onClick={() => onChange(wrapValue(value - 1, min, max))}
        className={`w-16 py-0.5 rounded-t-lg flex items-center justify-center text-[10px] transition-colors ${
          isDark
            ? 'text-slate-500 hover:text-sky-400 hover:bg-slate-800/70'
            : 'text-slate-400 hover:text-sky-600 hover:bg-slate-200/70'
        }`}
        title="Зменшити"
      >
        ▲
      </button>

      {/* Електронне вікно барабана з drag-and-drop */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{ height: `${ITEM_HEIGHT * (VISIBLE_RADIUS * 2 + 1)}px`, touchAction: 'none' }}
        className={`relative w-20 sm:w-24 overflow-hidden rounded-xl border select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${
          isDark
            ? 'bg-slate-950/90 border-slate-800 shadow-inner'
            : 'bg-white border-slate-200 shadow-inner'
        }`}
      >
        {/* Центральна електронна рамка підсвічування */}
        <div
          style={{ height: `${ITEM_HEIGHT}px` }}
          className={`absolute left-1 right-1 top-1/2 -translate-y-1/2 rounded-lg border pointer-events-none transition-colors ${centerBarClass}`}
        />

        {/* Верхній та нижній градієнт згасання */}
        <div
          className={`absolute inset-x-0 top-0 h-10 pointer-events-none z-10 bg-gradient-to-b ${
            isDark ? 'from-slate-950 via-slate-950/70 to-transparent' : 'from-white via-white/70 to-transparent'
          }`}
        />
        <div
          className={`absolute inset-x-0 bottom-0 h-10 pointer-events-none z-10 bg-gradient-to-t ${
            isDark ? 'from-slate-950 via-slate-950/70 to-transparent' : 'from-white via-white/70 to-transparent'
          }`}
        />

        {/* Цифри */}
        {slots.map((slot) => (
          <div
            key={slot.key}
            onClick={() => {
              if (!dragStateRef.current.hasMoved && slot.slotShift !== 0) {
                onChange(slot.val);
              }
            }}
            style={{
              height: `${ITEM_HEIGHT}px`,
              transform: `translateY(calc(-50% + ${slot.yOffset}px)) scale(${slot.scale})`,
              opacity: slot.opacity,
            }}
            className={`absolute left-0 right-0 top-1/2 flex items-center justify-center font-mono tabular-nums transition-[opacity] duration-75 ${
              slot.isCenter
                ? `text-2xl sm:text-3xl font-bold tracking-wider ${accentText}`
                : `text-lg font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`
            }`}
          >
            {String(slot.val).padStart(2, '0')}
          </div>
        ))}
      </div>

      {/* Кнопка вниз (+1) */}
      <button
        type="button"
        onClick={() => onChange(wrapValue(value + 1, min, max))}
        className={`w-16 py-0.5 rounded-b-lg flex items-center justify-center text-[10px] transition-colors ${
          isDark
            ? 'text-slate-500 hover:text-sky-400 hover:bg-slate-800/70'
            : 'text-slate-400 hover:text-sky-600 hover:bg-slate-200/70'
        }`}
        title="Збільшити"
      >
        ▼
      </button>
    </div>
  );
}

/**
 * Електронний блок вибору часу (Початок або Завершення)
 */
function DigitalTimeModule({
  title,
  timeStr,
  onTimeChange,
  accent = 'sky',
  isDark = true,
}) {
  const [hStr, mStr] = (timeStr || '08:30').split(':');
  const parsedH = parseInt(hStr, 10);
  const parsedM = parseInt(mStr, 10);
  const hour = Number.isNaN(parsedH) ? 8 : Math.min(23, Math.max(0, parsedH));
  const minute = Number.isNaN(parsedM) ? 30 : Math.min(59, Math.max(0, parsedM));

  const updateHour = (newH) => {
    onTimeChange(`${String(newH).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
  };

  const updateMinute = (newM) => {
    onTimeChange(`${String(hour).padStart(2, '0')}:${String(newM).padStart(2, '0')}`);
  };

  const badgeColor =
    accent === 'purple'
      ? 'text-purple-400 bg-purple-500/10 border-purple-500/30'
      : 'text-sky-400 bg-sky-500/10 border-sky-500/30';

  return (
    <div
      className={`p-4 rounded-2xl border flex flex-col items-center space-y-3 ${
        isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className="w-full flex items-center justify-between">
        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badgeColor}`}>
          {title}
        </span>
        <span
          className={`font-mono text-sm font-bold tracking-wider px-2 py-0.5 rounded-lg ${
            isDark ? 'bg-slate-950 text-slate-200' : 'bg-white text-slate-800 border border-slate-200'
          }`}
        >
          {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
        </span>
      </div>

      {/* Два перетягувані барабани: Години : Хвилини */}
      <div className="flex items-center justify-center gap-2 sm:gap-3">
        <DigitalWheelColumn
          value={hour}
          min={0}
          max={23}
          onChange={updateHour}
          label="Год"
          accent={accent}
          isDark={isDark}
        />

        <div className="flex flex-col items-center justify-center pt-3">
          <span
            className={`text-2xl font-mono font-bold animate-pulse ${
              accent === 'purple' ? 'text-purple-400' : 'text-sky-400'
            }`}
          >
            :
          </span>
        </div>

        <DigitalWheelColumn
          value={minute}
          min={0}
          max={59}
          onChange={updateMinute}
          label="Хв"
          accent={accent}
          isDark={isDark}
        />
      </div>
    </div>
  );
}

export default function ClockPicker({
  date,
  onDateChange,
  startTime,
  onStartTimeChange,
  endTime,
  onEndTimeChange,
  isDark = true,
}) {
  // Вибір швидкої академічної пари ЛНУ
  const handleSelectPair = (p) => {
    onStartTimeChange(p.start);
    onEndTimeChange(p.end);
  };

  // Перевірка, чи вибраний час збігається з парою
  const activePair = LNU_PAIRS.find(
    (p) => p.start === startTime && p.end === endTime
  );

  // Швидкий вибір дат
  const getTodayStr = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Розрахунок тривалості для інформативності
  const getDurationText = () => {
    const [sH, sM] = (startTime || '08:30').split(':').map(Number);
    const [eH, eM] = (endTime || '10:05').split(':').map(Number);
    const diffMins = eH * 60 + eM - (sH * 60 + sM);
    if (diffMins <= 0) return 'Некоректний інтервал (кінець раніше початку)';
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    if (hrs > 0 && mins > 0) return `Тривалість: ${hrs} год ${mins} хв`;
    if (hrs > 0) return `Тривалість: ${hrs} год`;
    return `Тривалість: ${mins} хв`;
  };

  const isInvalidRange = (() => {
    const [sH, sM] = (startTime || '08:30').split(':').map(Number);
    const [eH, eM] = (endTime || '10:05').split(':').map(Number);
    return eH * 60 + eM <= sH * 60 + sM;
  })();

  return (
    <div className="space-y-5 select-none">
      
      {/* 1. БЛОК РОЗКЛАДУ ПАР ЛНУ (В 1 КЛІК) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            🔔 Сітка пар ЛНУ ім. Івана Франка
          </label>
          <span className="text-[11px] text-slate-400">1 клік для точного часу</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
          {LNU_PAIRS.map((p) => {
            const isSelected = activePair?.pair === p.pair;
            return (
              <button
                key={p.pair}
                type="button"
                onClick={() => handleSelectPair(p)}
                className={`flex flex-col items-center justify-center py-2 px-2 rounded-xl text-center transition-all ${
                  isSelected
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 scale-[1.02] border border-sky-400'
                    : isDark
                    ? 'bg-slate-800/70 border border-slate-700/60 text-slate-300 hover:border-sky-500/50 hover:bg-slate-800'
                    : 'bg-slate-100 border border-slate-200 text-slate-700 hover:border-sky-500/50 hover:bg-white'
                }`}
              >
                <span className="text-xs font-bold">{p.name}</span>
                <span className={`text-[10px] mt-0.5 ${isSelected ? 'text-sky-100' : 'text-slate-400'}`}>
                  {p.start}–{p.end}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. ШВИДКИЙ ВИБІР ДАТИ */}
      <div className="pt-1">
        <label className="block text-xs font-semibold uppercase tracking-wider text-sky-400 mb-2">
          📅 Дата заняття
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onDateChange(getTodayStr(0))}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              date === getTodayStr(0)
                ? 'bg-sky-500 text-white border-sky-400'
                : isDark
                ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-sky-500'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:border-sky-500'
            }`}
          >
            Сьогодні
          </button>
          <button
            type="button"
            onClick={() => onDateChange(getTodayStr(1))}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              date === getTodayStr(1)
                ? 'bg-sky-500 text-white border-sky-400'
                : isDark
                ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-sky-500'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:border-sky-500'
            }`}
          >
            Завтра
          </button>
          <button
            type="button"
            onClick={() => onDateChange(getTodayStr(2))}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              date === getTodayStr(2)
                ? 'bg-sky-500 text-white border-sky-400'
                : isDark
                ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-sky-500'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:border-sky-500'
            }`}
          >
            Післязавтра
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className={`px-3 py-1.5 rounded-xl text-xs border focus:outline-none focus:border-sky-400 ${
              isDark
                ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                : 'bg-white border-slate-300 text-slate-800'
            }`}
          />
        </div>
      </div>

      {/* 3. ЕЛЕКТРОННИЙ ГОДИННИК З ПЕРЕТЯГУВАННЯМ ЦИФР */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            ⏱️ Електронний годинник (потягніть цифри вгору або вниз)
          </label>
          <span
            className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
              isInvalidRange
                ? 'bg-red-500/15 text-red-400'
                : isDark
                ? 'bg-slate-800 text-slate-300'
                : 'bg-slate-200/70 text-slate-700'
            }`}
          >
            {getDurationText()}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <DigitalTimeModule
            title="Початок"
            timeStr={startTime}
            onTimeChange={onStartTimeChange}
            accent="sky"
            isDark={isDark}
          />
          <DigitalTimeModule
            title="Завершення"
            timeStr={endTime}
            onTimeChange={onEndTimeChange}
            accent="purple"
            isDark={isDark}
          />
        </div>
      </div>

    </div>
  );
}
