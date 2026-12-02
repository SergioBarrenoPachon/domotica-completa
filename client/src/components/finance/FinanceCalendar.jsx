import React, { useState, useEffect, useMemo } from 'react';
import {
  Check,
  Plus,
  Edit3,
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Calendar as CalendarIcon,
  X,
  CheckCircle2,
  Clock
} from 'lucide-react';
import Modal from '../Modal';
import FinanceBreakdownsPanel from './FinanceBreakdownsPanel';
import { notify } from '../feedback/feedback';
import { formatMoney, formatCompactMoney } from '../../utils/format';

const FinanceYearView = React.lazy(() => import('./FinanceYearView'));

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function FinanceCalendar({
  api,
  monthData,
  currentMonth,
  selectedAccountId = null,
  selectedCardFilter = null,
  externalViewMode = 'grid',
  onSelectMonth,
  onTogglePaid,
  onMoveItemDay,
  onQuickAddTx,
  onEditItem,
  onSelectCategory = null
}) {
  const today = new Date();
  const viewMode = externalViewMode || 'grid';

  // Filtro visual en calendario: 'all' | 'income' | 'expense' | 'pending'
  const [typeFilter, setTypeFilter] = useState('all');

  const [selectedDay, setSelectedDay] = useState(() => {
    if (!monthData) return today.getDate() || 1;
    const isCurrent = today.getFullYear() === monthData.year && today.getMonth() + 1 === monthData.monthNumber;
    return isCurrent ? today.getDate() : 1;
  });

  // Modal táctil para mover un movimiento a otro día (cuadrícula 1-31)
  const [moveModalItem, setMoveModalItem] = useState(null);

  // Drag & Drop en escritorio
  const [draggingItem, setDraggingItem] = useState(null);
  const [dragOverDay, setDragOverDay] = useState(null);

  // Añadido rápido en el día seleccionado
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickType, setQuickType] = useState('gasto');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickFrequency, setQuickFrequency] = useState('puntual');
  const [quickAccountId, setQuickAccountId] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  useEffect(() => {
    if (!monthData) return;
    const isCurrent = today.getFullYear() === monthData.year && today.getMonth() + 1 === monthData.monthNumber;
    setSelectedDay((prev) => {
      if (!prev || prev < 1 || prev > (monthData.daysInMonth || 31)) {
        return isCurrent ? today.getDate() : 1;
      }
      return prev;
    });
  }, [monthData, currentMonth]);

  const {
    year = today.getFullYear(),
    monthNumber = today.getMonth() + 1,
    daysInMonth = 30,
    firstDayOfWeek = 0,
    dailyBreakdown = {},
    items: rawItems = [],
    accountsSummary = []
  } = monthData || {};

  const defaultAccountId = accountsSummary.find((a) => a.isDefault)?.id || accountsSummary[0]?.id || 'acc-sabadell';

  const matchesFilters = (item) => {
    if (selectedAccountId && !(item.accountId === selectedAccountId || (!item.accountId && selectedAccountId === defaultAccountId))) {
      return false;
    }
    if (selectedAccountId && selectedCardFilter) {
      if (selectedCardFilter === 'direct' && item.cardId) return false;
      if (selectedCardFilter !== 'direct' && item.cardId !== selectedCardFilter) return false;
    }
    if (typeFilter === 'income' && item.type !== 'ingreso') return false;
    if (typeFilter === 'expense' && item.type !== 'gasto') return false;
    if (typeFilter === 'pending' && item.paid) return false;
    return true;
  };

  const activeDailyBreakdown = useMemo(() => {
    const res = {};
    for (let d = 1; d <= daysInMonth; d++) {
      const orig = dailyBreakdown[d] || { day: d, items: [] };
      const filtered = (orig.items || []).filter(matchesFilters);
      const incomes = filtered.filter((i) => i.type === 'ingreso');
      const expenses = filtered.filter((i) => i.type === 'gasto');
      const dayIncome = Math.round(incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100;
      const dayExpenses = Math.round(expenses.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100;
      res[d] = {
        day: d,
        items: filtered,
        incomes,
        expenses,
        dayIncome,
        dayExpenses,
        hasPending: filtered.some((i) => !i.paid),
        allSettled: filtered.length > 0 && filtered.every((i) => i.paid)
      };
    }
    return res;
  }, [dailyBreakdown, daysInMonth, selectedAccountId, selectedCardFilter, defaultAccountId, typeFilter]);

  const filteredItemsAll = useMemo(
    () => rawItems.filter(matchesFilters),
    [rawItems, selectedAccountId, selectedCardFilter, defaultAccountId, typeFilter]
  );

  const filteredTotals = useMemo(() => {
    const inc = filteredItemsAll.filter((i) => i.type === 'ingreso').reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const exp = filteredItemsAll.filter((i) => i.type === 'gasto').reduce((s, i) => s + (Number(i.amount) || 0), 0);
    return { count: filteredItemsAll.length, inc, exp };
  }, [filteredItemsAll]);

  const isCurrentViewingMonth = today.getFullYear() === year && today.getMonth() + 1 === monthNumber;
  const currentDayNumber = today.getDate();

  const leadingBlanks = Array.from({ length: Math.max(0, firstDayOfWeek) }, (_, i) => i);
  const days = Array.from({ length: Math.max(1, daysInMonth) }, (_, i) => i + 1);

  const formattedMonthLabel = useMemo(() => {
    const d = new Date(year, monthNumber - 1, 1);
    return d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  }, [year, monthNumber]);

  const selectedDayData = activeDailyBreakdown[selectedDay] || {
    day: selectedDay,
    items: [],
    incomes: [],
    expenses: [],
    dayIncome: 0,
    dayExpenses: 0
  };

  const selectedDayWeekday = useMemo(() => {
    const d = new Date(year, monthNumber - 1, selectedDay);
    return d.toLocaleDateString('es-ES', { weekday: 'long' });
  }, [year, monthNumber, selectedDay]);

  const handleConfirmMove = async (targetDay) => {
    if (!moveModalItem || !onMoveItemDay) return;
    await onMoveItemDay(moveModalItem.id, targetDay);
    setSelectedDay(targetDay);
    setMoveModalItem(null);
    notify.success(`Movido al día ${targetDay}`);
  };

  const handleDropOnDay = async (e, targetDay) => {
    e.preventDefault();
    setDragOverDay(null);
    let itemToMove = draggingItem;
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.id) itemToMove = parsed;
      }
    } catch (_) {}

    if (itemToMove?.id && onMoveItemDay && Number(itemToMove.dayOfMonth) !== targetDay) {
      await onMoveItemDay(itemToMove.id, targetDay);
      setSelectedDay(targetDay);
      notify.success(`Movido al día ${targetDay}`);
    }
    setDraggingItem(null);
  };

  const handleQuickSubmit = async (e) => {
    e.preventDefault();
    const cleanAmt = parseFloat(String(quickAmount).replace(/\s+/g, '').replace('€', '').replace(',', '.'));
    if (!quickTitle.trim() || Number.isNaN(cleanAmt) || cleanAmt <= 0) {
      notify.warning('Introduce un concepto y un importe mayor que 0');
      return;
    }
    try {
      setQuickSaving(true);
      await onQuickAddTx?.({
        title: quickTitle.trim(),
        amount: cleanAmt,
        type: quickType,
        dayOfMonth: selectedDay,
        frequency: quickFrequency,
        accountId: quickAccountId || selectedAccountId || defaultAccountId,
        cardId: selectedCardFilter && selectedCardFilter !== 'direct' ? selectedCardFilter : undefined
      });
      setQuickTitle('');
      setQuickAmount('');
      setShowQuickAdd(false);
      notify.success(`${quickType === 'ingreso' ? 'Ingreso' : 'Gasto'} añadido al día ${selectedDay}`);
    } catch (err) {
      notify.error(err.message || 'No se pudo guardar');
    } finally {
      setQuickSaving(false);
    }
  };

  if (viewMode === 'month') {
    return (
      <React.Suspense
        fallback={
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-44 rounded-3xl bg-plate border border-line" />
            ))}
          </div>
        }
      >
        <FinanceYearView
          api={api}
          currentMonth={currentMonth}
          selectedAccountId={selectedAccountId}
          selectedCardFilter={selectedCardFilter}
          accounts={accountsSummary}
          onSelectMonth={(m) => onSelectMonth?.(m)}
          onEditItem={onEditItem}
        />
      </React.Suspense>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra superior: Filtros rápidos + Leyenda inequívoca Ingreso vs Gasto vs Pagado */}
      <div className="atelier-plate p-3.5 sm:p-4 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: `Todos (${filteredTotals.count})` },
            { id: 'income', label: 'Ingresos', dot: 'bg-moss' },
            { id: 'expense', label: 'Gastos', dot: 'bg-signal' },
            { id: 'pending', label: 'Pendientes', dot: 'bg-ochre' }
          ].map((f) => {
            const active = typeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 flex-shrink-0 border transition-colors touch-press ${
                  active
                    ? 'bg-ink text-plate border-ink'
                    : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                }`}
              >
                {f.dot && <span className={`w-2 h-2 rounded-full ${f.dot}`} />}
                <span>{f.label}</span>
              </button>
            );
          })}
        </div>

        {/* Leyenda clara de lectura */}
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap text-[11px] text-ink-secondary">
          <span className="flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded bg-moss-soft border-l-[3px] border-moss inline-block" />
            Ingreso (+€)
          </span>
          <span className="flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded bg-signal-soft border-l-[3px] border-signal inline-block" />
            Gasto (-€)
          </span>
          <span className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-moss" />
            Liquidado (sin tachar)
          </span>
        </div>
      </div>

      {/* Layout Split: Cuadrícula Mensual (7 cols en tablet/desktop) + Inspector Táctil del Día (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* CUADRÍCULA MENSUAL */}
        <div className="lg:col-span-7 xl:col-span-8 atelier-plate rounded-[24px] p-2.5 sm:p-4 space-y-2.5">
          {/* Encabezados días de la semana */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {WEEKDAYS.map((dayName) => (
              <div
                key={dayName}
                className="text-center font-mono text-[10px] sm:text-[10.5px] uppercase tracking-[0.08em] sm:tracking-[0.12em] text-ink-muted py-1 font-semibold"
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Casillas del mes */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {leadingBlanks.map((b) => (
              <div key={`blank-${b}`} className="min-h-[58px] sm:min-h-[112px] rounded-xl bg-recessed/25" />
            ))}

            {days.map((dayNum) => {
              const d = activeDailyBreakdown[dayNum];
              const isToday = isCurrentViewingMonth && dayNum === currentDayNumber;
              const isSelected = selectedDay === dayNum;
              const isDragOver = dragOverDay === dayNum;
              const hasIncomes = d.dayIncome > 0;
              const hasExpenses = d.dayExpenses > 0;
              const hasExtraPay = d.incomes.some((i) => i.isExtraPay);

              return (
                <div
                  key={`cal-day-${dayNum}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDay(dayNum)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDay(dayNum);
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverDay !== dayNum) setDragOverDay(dayNum);
                  }}
                  onDragLeave={() => {
                    if (dragOverDay === dayNum) setDragOverDay(null);
                  }}
                  onDrop={(e) => handleDropOnDay(e, dayNum)}
                  className={`relative min-h-[58px] sm:min-h-[114px] p-1 sm:p-2 rounded-xl sm:rounded-2xl border flex flex-col justify-between transition-all cursor-pointer select-none ${
                    isDragOver
                      ? 'bg-ochre-soft border-ochre ring-2 ring-ochre scale-[1.02] z-20'
                      : isSelected
                      ? 'bg-elevated border-ink ring-2 ring-ink/15 shadow-plate z-10'
                      : isToday
                      ? 'bg-plate border-signal/60'
                      : d.items.length > 0
                      ? 'bg-plate border-line hover:border-line-strong'
                      : 'bg-recessed/40 border-line/60 hover:border-line'
                  }`}
                >
                  {/* Fila superior: Número de día + estado */}
                  <div className="flex items-center justify-between gap-0.5">
                    <span
                      className={`font-mono text-[11px] sm:text-[13px] font-bold px-1.5 py-0.5 rounded-md tabular leading-none ${
                        isToday
                          ? 'bg-signal text-[#FAF8F3]'
                          : isSelected
                          ? 'bg-ink text-plate'
                          : 'text-ink'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-0.5">
                      {hasExtraPay && (
                        <span
                          className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-md bg-ochre-soft text-ochre flex items-center justify-center"
                          title="Incluye Paga Extra"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {d.allSettled && (
                        <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-moss flex-shrink-0" title="Todo liquidado" />
                      )}
                    </div>
                  </div>

                  {/* Móvil (<sm): Indicadores visuales nítidos + contador (cero textos cortados ni números rotos) */}
                  <div className="sm:hidden flex flex-col gap-1 mt-auto pt-1">
                    {(hasIncomes || hasExpenses) && (
                      <>
                        <div className="flex items-center justify-center gap-1">
                          {hasIncomes && (
                            <span className="h-1.5 flex-1 rounded-full bg-moss" title={`Ingresos: +${formatMoney(d.dayIncome)}€`} />
                          )}
                          {hasExpenses && (
                            <span className="h-1.5 flex-1 rounded-full bg-signal" title={`Gastos: -${formatMoney(d.dayExpenses)}€`} />
                          )}
                        </div>
                        <span className="font-mono text-[9px] font-bold text-ink-secondary text-center leading-none tabular">
                          {d.items.length} {d.items.length === 1 ? 'mov' : 'movs'}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Tablet / Escritorio (>=sm): Cápsulas diferenciadas Ingreso vs Gasto SIN TACHAR */}
                  <div className="hidden sm:flex flex-col gap-1 my-1 overflow-hidden">
                    {d.items.slice(0, 3).map((item) => {
                      const isIncome = item.type === 'ingreso';
                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', JSON.stringify({ id: item.id, dayOfMonth: item.dayOfMonth }));
                            setDraggingItem(item);
                          }}
                          onDragEnd={() => {
                            setDraggingItem(null);
                            setDragOverDay(null);
                          }}
                          title={`${item.title} (${isIncome ? '+' : '-'}${formatMoney(item.amount)}€) · ${item.paid ? 'Liquidado' : 'Pendiente'}`}
                          className={`px-1.5 py-0.5 rounded-md border-l-[3px] flex items-center justify-between gap-1 text-[10px] leading-tight transition-colors ${
                            isIncome
                              ? item.isExtraPay
                                ? 'bg-ochre-soft border-ochre text-ink'
                                : 'bg-moss-soft border-moss text-ink'
                              : 'bg-signal-soft border-signal text-ink'
                          }`}
                        >
                          <span className="flex items-center gap-1 min-w-0 font-semibold truncate">
                            {item.paid && (
                              <span
                                className={`w-3 h-3 rounded-full flex items-center justify-center flex-shrink-0 ${
                                  isIncome ? 'bg-moss text-[#FAF8F3]' : 'bg-ink text-plate'
                                }`}
                              >
                                <Check className="w-2 h-2 stroke-[3.5]" />
                              </span>
                            )}
                            <span className="truncate">{item.title}</span>
                          </span>
                          <span className={`font-mono font-bold tabular whitespace-nowrap flex-shrink-0 ${isIncome ? 'text-moss' : 'text-signal'}`}>
                            {isIncome ? '+' : '-'}{formatCompactMoney(item.amount)}
                          </span>
                        </div>
                      );
                    })}

                    {d.items.length > 3 && (
                      <span className="font-mono text-[9.5px] font-bold text-ink-muted px-1">
                        +{d.items.length - 3} más
                      </span>
                    )}
                  </div>

                  {/* Pie de casilla en tablet/escritorio: resumen diario separado */}
                  {(hasIncomes || hasExpenses) && (
                    <div className="hidden sm:flex items-center justify-between gap-1 pt-1 border-t border-line/60 font-mono text-[9.5px] font-bold tabular">
                      <span className="text-moss whitespace-nowrap">
                        {hasIncomes ? `+${formatCompactMoney(d.dayIncome)}€` : ''}
                      </span>
                      <span className="text-signal whitespace-nowrap">
                        {hasExpenses ? `-${formatCompactMoney(d.dayExpenses)}€` : ''}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* PANEL INSPECTOR TÁCTIL DEL DÍA SELECCIONADO */}
        <aside className="lg:col-span-5 xl:col-span-4 atelier-plate rounded-[24px] p-4 sm:p-5 space-y-4 lg:sticky lg:top-24">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
            <div className="min-w-0">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted block capitalize">
                {selectedDayWeekday}
              </span>
              <h3 className="font-editorial text-2xl sm:text-3xl text-ink leading-none mt-1">
                Día {selectedDay} · <span className="capitalize">{formattedMonthLabel.split(' ')[0]}</span>
              </h3>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => setSelectedDay((d) => (d > 1 ? d - 1 : daysInMonth))}
                className="min-w-[40px] min-h-[42px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press"
                aria-label="Día anterior"
                title="Día anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDay((d) => (d < daysInMonth ? d + 1 : 1))}
                className="min-w-[40px] min-h-[42px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press"
                aria-label="Día siguiente"
                title="Día siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowQuickAdd((prev) => !prev)}
                className={`min-h-[42px] px-3 rounded-xl font-semibold text-xs flex items-center gap-1 transition-colors touch-press ${
                  showQuickAdd
                    ? 'bg-recessed text-ink border border-line-strong'
                    : 'bg-ink text-plate hover:opacity-90'
                }`}
              >
                {showQuickAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{showQuickAdd ? 'Cerrar' : 'Añadir'}</span>
              </button>
            </div>
          </div>

          {/* Totales del día seleccionado */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-2xl bg-moss-soft border border-moss/25">
              <span className="font-mono text-[10px] uppercase tracking-wider text-moss font-bold flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 flex-shrink-0" />
                Ingresos
              </span>
              <p className="font-mono text-[clamp(1rem,4vw,1.15rem)] font-bold text-moss tabular whitespace-nowrap mt-0.5">
                +{formatMoney(selectedDayData.dayIncome)}€
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-signal-soft border border-signal/25">
              <span className="font-mono text-[10px] uppercase tracking-wider text-signal font-bold flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0" />
                Gastos
              </span>
              <p className="font-mono text-[clamp(1rem,4vw,1.15rem)] font-bold text-signal tabular whitespace-nowrap mt-0.5">
                -{formatMoney(selectedDayData.dayExpenses)}€
              </p>
            </div>
          </div>

          {/* Formulario rápido inline en este día */}
          {showQuickAdd && (
            <form onSubmit={handleQuickSubmit} className="p-3.5 rounded-2xl bg-recessed border border-line space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-plate border border-line">
                <button
                  type="button"
                  onClick={() => setQuickType('gasto')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors touch-press ${
                    quickType === 'gasto' ? 'bg-signal text-[#FAF8F3]' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Gasto (-€)
                </button>
                <button
                  type="button"
                  onClick={() => setQuickType('ingreso')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors touch-press ${
                    quickType === 'ingreso' ? 'bg-moss text-[#FAF8F3]' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Ingreso (+€)
                </button>
              </div>

              <input
                type="text"
                required
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={quickType === 'ingreso' ? 'Ej: Nómina, Reembolso...' : 'Ej: Mercadona, Luz, Seguro...'}
                className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={quickAmount}
                  onChange={(e) => setQuickAmount(e.target.value)}
                  placeholder="Importe €"
                  className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
                />
                <select
                  value={quickFrequency}
                  onChange={(e) => setQuickFrequency(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl atelier-input text-xs font-semibold"
                >
                  <option value="puntual">Solo este día</option>
                  <option value="mensual">Mensual</option>
                </select>
              </div>

              {accountsSummary.length > 0 && (
                <select
                  value={quickAccountId || selectedAccountId || defaultAccountId}
                  onChange={(e) => setQuickAccountId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl atelier-input text-xs font-semibold"
                >
                  {accountsSummary.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance)}€)
                    </option>
                  ))}
                </select>
              )}

              <button
                type="submit"
                disabled={quickSaving}
                className="w-full min-h-[46px] rounded-xl bg-ink text-plate font-semibold text-sm touch-press disabled:opacity-50"
              >
                {quickSaving ? 'Guardando...' : `Guardar en día ${selectedDay}`}
              </button>
            </form>
          )}

          {/* Listado del día: Ingresos y Gastos separados claramente y SIN TACHAR */}
          {selectedDayData.items.length === 0 ? (
            <div className="p-6 rounded-2xl bg-recessed/50 border border-line text-center space-y-1.5">
              <CalendarIcon className="w-7 h-7 text-ink-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">Sin movimientos el día {selectedDay}</p>
              <p className="text-xs text-ink-muted">Pulsa «Añadir» para registrar un ingreso o gasto aquí.</p>
            </div>
          ) : (
            <div className="space-y-4 max-h-[540px] overflow-y-auto no-scrollbar pr-0.5">
              {/* Bloque INGRESOS */}
              {selectedDayData.incomes.length > 0 && (
                <div className="space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-moss font-bold flex items-center gap-1.5">
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    Ingresos ({selectedDayData.incomes.length})
                  </span>
                  {selectedDayData.incomes.map((item) => (
                    <DayMovementCard
                      key={item.id}
                      item={item}
                      onTogglePaid={onTogglePaid}
                      onEdit={() => onEditItem?.(item)}
                      onMove={() => setMoveModalItem(item)}
                    />
                  ))}
                </div>
              )}

              {/* Bloque GASTOS */}
              {selectedDayData.expenses.length > 0 && (
                <div className="space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-signal font-bold flex items-center gap-1.5">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Gastos ({selectedDayData.expenses.length})
                  </span>
                  {selectedDayData.expenses.map((item) => (
                    <DayMovementCard
                      key={item.id}
                      item={item}
                      onTogglePaid={onTogglePaid}
                      onEdit={() => onEditItem?.(item)}
                      onMove={() => setMoveModalItem(item)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* AGRUPADOS Y DESGLOSES DEL MES (Grupos, Categorías y Cuentas/Tarjetas) */}
      <FinanceBreakdownsPanel
        items={filteredItemsAll}
        accounts={accountsSummary}
        periodLabel={formattedMonthLabel}
        onEditItem={onEditItem}
        onSelectCategory={onSelectCategory}
      />

      {/* MODAL TÁCTIL PARA MOVER UN MOVIMIENTO A OTRO DÍA (CUADRÍCULA 1–31) */}
      <Modal
        isOpen={Boolean(moveModalItem)}
        onClose={() => setMoveModalItem(null)}
        title="Cambiar día del movimiento"
        subtitle={moveModalItem ? `${moveModalItem.title} · actualmente el día ${moveModalItem.dayOfMonth}` : ''}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <p className="text-xs text-ink-secondary">
            Toca el día al que quieres mover este movimiento en <strong className="text-ink capitalize">{formattedMonthLabel}</strong>:
          </p>
          <div className="grid grid-cols-7 gap-2">
            {days.map((dNum) => {
              const isCurrent = moveModalItem?.dayOfMonth === dNum;
              return (
                <button
                  key={`pick-${dNum}`}
                  type="button"
                  onClick={() => handleConfirmMove(dNum)}
                  className={`min-h-[46px] rounded-xl font-mono text-sm font-bold border transition-all touch-press ${
                    isCurrent
                      ? 'bg-signal text-[#FAF8F3] border-signal'
                      : 'bg-recessed hover:bg-ink hover:text-plate text-ink border-line'
                  }`}
                >
                  {dNum}
                </button>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Tarjeta individual de movimiento en el Inspector del Día (NUNCA tacha el texto al marcar) */
function DayMovementCard({ item, onTogglePaid, onEdit, onMove }) {
  const isIncome = item.type === 'ingreso';

  return (
    <div
      className={`p-3.5 rounded-2xl border border-line border-l-[4px] bg-elevated/60 space-y-2.5 transition-colors ${
        isIncome ? (item.isExtraPay ? 'border-l-ochre' : 'border-l-moss') : 'border-l-signal'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onTogglePaid?.(item)}
            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border-2 flex-shrink-0 transition-all touch-press ${
              item.paid
                ? isIncome
                  ? 'bg-moss border-moss text-[#FAF8F3]'
                  : 'bg-ink border-ink text-plate'
                : 'bg-recessed border-line-strong text-transparent hover:border-ochre'
            }`}
            aria-label={item.paid ? `Desmarcar ${item.title}` : `Marcar ${item.title} como liquidado`}
          >
            <Check className="w-5 h-5 stroke-[3]" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-bold text-ink leading-snug break-words">
                {item.title}
              </p>
              {item.isExtraPay && (
                <span className="font-mono text-[9.5px] uppercase font-bold px-1.5 py-0.5 rounded bg-ochre-soft text-ochre">
                  Paga Extra
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-ink-muted mt-1">
              <span>{item.category}</span>
              {item.bankName && (
                <>
                  <span>·</span>
                  <span className="font-mono text-cobalt font-semibold">
                    {item.cardName && item.cardName !== item.bankName ? item.cardName : item.bankName}
                  </span>
                </>
              )}
              <span>·</span>
              {item.paid ? (
                <span className="inline-flex items-center gap-1 font-mono font-bold text-moss">
                  <CheckCircle2 className="w-3 h-3" />
                  {isIncome ? 'Cobrado' : 'Pagado'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-ochre">
                  <Clock className="w-3 h-3" />
                  Pendiente
                </span>
              )}
            </div>
          </div>
        </div>

        <span className={`font-mono text-sm sm:text-base font-bold tabular whitespace-nowrap flex-shrink-0 ${isIncome ? 'text-moss' : 'text-signal'}`}>
          {isIncome ? '+' : '-'}{formatMoney(item.amount)}€
        </span>
      </div>

      {/* Acciones táctiles rápidas */}
      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-line/70">
        <button
          type="button"
          onClick={onMove}
          className="min-h-[38px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>Mover día</span>
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="min-h-[38px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Editar</span>
        </button>
      </div>
    </div>
  );
}

export default React.memo(FinanceCalendar);
