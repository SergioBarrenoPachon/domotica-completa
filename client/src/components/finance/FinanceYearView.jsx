import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  TrendingUp,
  TrendingDown,
  Wallet,
  Sparkles,
  ArrowRight,
  Layers,
  Clock
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import FinanceBreakdownsPanel from './FinanceBreakdownsPanel';
import { formatMoney, round2 } from '../../utils/format';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const MONTH_SHORT_NAMES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
];

const PERIOD_FILTERS = [
  { id: '12m', label: 'Año (12M)' },
  { id: 's1', label: '1er Semestre' },
  { id: 's2', label: '2º Semestre' },
  { id: 'trailing6', label: 'Últimos 6M' },
  { id: 'q1', label: 'T1' },
  { id: 'q2', label: 'T2' },
  { id: 'q3', label: 'T3' },
  { id: 'q4', label: 'T4' }
];

export default function FinanceYearView({
  api,
  currentMonth,
  onSelectMonth,
  selectedAccountId = null,
  selectedCardFilter = null,
  accounts = [],
  onEditItem = null
}) {
  const initialYear = useMemo(() => {
    if (!currentMonth) return new Date().getFullYear();
    const y = parseInt(currentMonth.split('-')[0], 10);
    return Number.isNaN(y) ? new Date().getFullYear() : y;
  }, [currentMonth]);

  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [yearData, setYearData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [periodFilter, setPeriodFilter] = useState('12m');
  const [chartType, setChartType] = useState('flow'); // 'flow' | 'bars' | 'cumulative'

  useEffect(() => {
    let active = true;
    const loadYearData = async () => {
      setLoading(true);
      try {
        const res = await api.getYearFinance(selectedYear);
        const data = res && res.data ? res.data : res;
        if (active && data && data.months) {
          setYearData(data);
        }
      } catch (err) {
        console.error('Error cargando proyección anual:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadYearData();
    return () => {
      active = false;
    };
  }, [api, selectedYear]);

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentMonthNumber = now.getMonth() + 1;

  const defaultAccountId = accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || 'acc-sabadell';

  // Recalcular los 12 meses respetando filtro de cuenta/tarjeta si está activo
  const fullYearMonths = useMemo(() => {
    if (!yearData?.months) return [];
    let runningCumulative = 0;

    return yearData.months.map((m) => {
      const monthItems = (m.items || []).filter((item) => {
        if (!selectedAccountId) return true;
        const matchAcc = item.accountId === selectedAccountId || (!item.accountId && selectedAccountId === defaultAccountId);
        if (!matchAcc) return false;
        if (selectedCardFilter === 'direct') return !item.cardId;
        if (selectedCardFilter) return item.cardId === selectedCardFilter;
        return true;
      });

      const income = round2(monthItems.filter((i) => i.type === 'ingreso').reduce((s, i) => s + (Number(i.amount) || 0), 0));
      const expenses = round2(monthItems.filter((i) => i.type === 'gasto').reduce((s, i) => s + (Number(i.amount) || 0), 0));
      const fixedExpenses = round2(monthItems.filter((i) => i.type === 'gasto' && i.isRecurring).reduce((s, i) => s + (Number(i.amount) || 0), 0));
      const punctualExpenses = round2(monthItems.filter((i) => i.type === 'gasto' && !i.isRecurring).reduce((s, i) => s + (Number(i.amount) || 0), 0));

      const balance = round2(income - expenses);
      runningCumulative = round2(runningCumulative + balance);
      const rate = income > 0 ? Math.round((balance / income) * 100) : 0;
      const monthIdx = m.monthNumber - 1;

      const highlights = monthItems
        .filter(
          (item) =>
            item.isExtraPay ||
            item.frequency === 'anual' ||
            item.frequency === 'semestral' ||
            item.title?.toLowerCase().includes('extra') ||
            Number(item.amount) >= 500
        )
        .map((i) => ({
          id: i.id,
          title: i.title,
          amount: i.amount,
          type: i.type,
          isExtraPay: Boolean(i.isExtraPay)
        }));

      return {
        ...m,
        items: monthItems,
        itemsCount: monthItems.length,
        income,
        expenses,
        fixedExpenses,
        punctualExpenses,
        balance,
        cumulativeSavings: runningCumulative,
        savingsRate: rate,
        highlights,
        monthName: MONTH_NAMES[monthIdx],
        shortName: MONTH_SHORT_NAMES[monthIdx]
      };
    });
  }, [yearData, selectedAccountId, selectedCardFilter, defaultAccountId]);

  const displayMonths = useMemo(() => {
    if (fullYearMonths.length === 0) return [];
    switch (periodFilter) {
      case 's1':
        return fullYearMonths.filter((m) => m.monthNumber >= 1 && m.monthNumber <= 6);
      case 's2':
        return fullYearMonths.filter((m) => m.monthNumber >= 7 && m.monthNumber <= 12);
      case 'trailing6': {
        const start = Math.max(1, currentMonthNumber - 5);
        const end = Math.min(12, currentMonthNumber);
        return fullYearMonths.filter((m) => m.monthNumber >= start && m.monthNumber <= end);
      }
      case 'q1':
        return fullYearMonths.filter((m) => m.monthNumber >= 1 && m.monthNumber <= 3);
      case 'q2':
        return fullYearMonths.filter((m) => m.monthNumber >= 4 && m.monthNumber <= 6);
      case 'q3':
        return fullYearMonths.filter((m) => m.monthNumber >= 7 && m.monthNumber <= 9);
      case 'q4':
        return fullYearMonths.filter((m) => m.monthNumber >= 10 && m.monthNumber <= 12);
      case '12m':
      default:
        return fullYearMonths;
    }
  }, [fullYearMonths, periodFilter, currentMonthNumber]);

  const periodItems = useMemo(
    () => displayMonths.flatMap((m) => m.items || []),
    [displayMonths]
  );

  const periodMetrics = useMemo(() => {
    if (displayMonths.length === 0) {
      return {
        totalIncome: 0,
        totalExpenses: 0,
        netSavings: 0,
        avgNetPerMonth: 0,
        avgSavingsRate: 0,
        bestMonth: null,
        highestExpenseMonth: null
      };
    }

    let totalIncome = 0;
    let totalExpenses = 0;
    let netSavings = 0;
    let bestMonth = displayMonths[0];
    let highestExpenseMonth = displayMonths[0];

    displayMonths.forEach((m) => {
      totalIncome += m.income;
      totalExpenses += m.expenses;
      netSavings += m.balance;
      if (m.balance > (bestMonth.balance ?? -Infinity)) bestMonth = m;
      if (m.expenses > (highestExpenseMonth.expenses ?? -Infinity)) highestExpenseMonth = m;
    });

    totalIncome = round2(totalIncome);
    totalExpenses = round2(totalExpenses);
    netSavings = round2(netSavings);
    const avgNetPerMonth = round2(netSavings / displayMonths.length);
    const avgSavingsRate = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0;

    return {
      totalIncome,
      totalExpenses,
      netSavings,
      avgNetPerMonth,
      avgSavingsRate,
      bestMonth,
      highestExpenseMonth
    };
  }, [displayMonths]);

  const activePeriodLabel = PERIOD_FILTERS.find((p) => p.id === periodFilter)?.label || `${selectedYear}`;

  const renderTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const pt = payload[0]?.payload;
    if (!pt) return null;
    const isSurplus = pt.balance >= 0;

    return (
      <div className="atelier-elevated p-3.5 rounded-2xl text-xs space-y-1.5 min-w-[205px]">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-line">
          <span className="font-bold text-ink">{pt.monthName} {selectedYear}</span>
          <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-md ${isSurplus ? 'bg-moss-soft text-moss' : 'bg-signal-soft text-signal'}`}>
            {isSurplus ? 'Superávit' : 'Déficit'}
          </span>
        </div>
        <div className="space-y-1 font-mono tabular">
          <div className="flex justify-between gap-3 text-moss">
            <span className="text-ink-secondary">Ingresos:</span>
            <strong>+{formatMoney(pt.income)}€</strong>
          </div>
          <div className="flex justify-between gap-3 text-signal">
            <span className="text-ink-secondary">Gastos:</span>
            <strong>-{formatMoney(pt.expenses)}€</strong>
          </div>
          <div className={`flex justify-between gap-3 pt-1 border-t border-line font-bold ${isSurplus ? 'text-moss' : 'text-signal'}`}>
            <span>Neto mes:</span>
            <span>{isSurplus ? '+' : ''}{formatMoney(pt.balance)}€</span>
          </div>
          <div className="flex justify-between gap-3 text-ochre font-bold">
            <span className="text-ink-muted font-normal">Acumulado:</span>
            <span>{pt.cumulativeSavings >= 0 ? '+' : ''}{formatMoney(pt.cumulativeSavings)}€</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. CABECERA + SELECTOR DE AÑO + FILTRO TEMPORAL */}
      <div className="atelier-plate rounded-[24px] overflow-hidden">
        <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-line">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-ochre-soft text-ochre border border-ochre/30 flex items-center justify-center flex-shrink-0">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ochre font-bold block">
                Calendario por Meses · {displayMonths.length} meses en vista
              </span>
              <h3 className="font-editorial text-2xl sm:text-3xl text-ink leading-tight">
                Visión Multimes {selectedYear}
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y - 1)}
                className="min-w-[42px] min-h-[42px] rounded-xl bg-plate hover:bg-elevated text-ink flex items-center justify-center touch-press"
                aria-label="Año anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 font-mono font-bold text-base text-ink tabular min-w-[68px] text-center">
                {selectedYear}
              </span>
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y + 1)}
                className="min-w-[42px] min-h-[42px] rounded-xl bg-plate hover:bg-elevated text-ink flex items-center justify-center touch-press"
                aria-label="Año siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {selectedYear !== now.getFullYear() && (
              <button
                type="button"
                onClick={() => setSelectedYear(now.getFullYear())}
                className="min-h-[44px] px-4 rounded-2xl bg-ink text-plate text-xs font-semibold touch-press"
              >
                Año actual ({now.getFullYear()})
              </button>
            )}
          </div>
        </div>

        {/* Ventana temporal (táctil horizontal en móvil, wrap en tablet/escritorio) */}
        <div className="px-4 sm:px-6 py-3 bg-recessed/50 border-b border-line flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
          {PERIOD_FILTERS.map((pf) => {
            const active = periodFilter === pf.id;
            return (
              <button
                key={pf.id}
                type="button"
                onClick={() => setPeriodFilter(pf.id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex-shrink-0 border transition-colors touch-press ${
                  active
                    ? 'bg-ink text-plate border-ink'
                    : 'bg-plate text-ink-secondary border-line hover:text-ink'
                }`}
              >
                {pf.label}
              </button>
            );
          })}
        </div>

        {/* 4 KPIs del periodo (grid gap-px para que los números grandes nunca rompan) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line">
          <div className="bg-plate p-3.5 sm:p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-moss font-bold flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Ingresos</span>
            </span>
            <p className="font-mono text-[clamp(1rem,4vw,1.45rem)] font-bold text-moss tabular whitespace-nowrap mt-1">
              +{formatMoney(periodMetrics.totalIncome)}€
            </p>
            <span className="text-[11px] text-ink-muted block mt-0.5">
              ~{formatMoney(displayMonths.length > 0 ? periodMetrics.totalIncome / displayMonths.length : 0)}€/mes
            </span>
          </div>

          <div className="bg-plate p-3.5 sm:p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-signal font-bold flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Gastos</span>
            </span>
            <p className="font-mono text-[clamp(1rem,4vw,1.45rem)] font-bold text-signal tabular whitespace-nowrap mt-1">
              -{formatMoney(periodMetrics.totalExpenses)}€
            </p>
            <span className="text-[11px] text-ink-muted block mt-0.5">
              ~{formatMoney(displayMonths.length > 0 ? periodMetrics.totalExpenses / displayMonths.length : 0)}€/mes
            </span>
          </div>

          <div className="bg-plate p-3.5 sm:p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt font-bold flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Ahorro Neto ({periodMetrics.avgSavingsRate}%)</span>
            </span>
            <p className={`font-mono text-[clamp(1rem,4vw,1.45rem)] font-bold tabular whitespace-nowrap mt-1 ${periodMetrics.netSavings >= 0 ? 'text-moss' : 'text-signal'}`}>
              {periodMetrics.netSavings >= 0 ? '+' : ''}{formatMoney(periodMetrics.netSavings)}€
            </p>
            <span className="text-[11px] text-ink-muted block mt-0.5">
              Media: {periodMetrics.avgNetPerMonth >= 0 ? '+' : ''}{formatMoney(periodMetrics.avgNetPerMonth)}€/mes
            </span>
          </div>

          <div className="bg-plate p-3.5 sm:p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ochre font-bold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Mejor Mes</span>
            </span>
            {periodMetrics.bestMonth ? (
              <>
                <p className="font-editorial text-xl sm:text-2xl text-ink leading-tight mt-0.5">
                  {periodMetrics.bestMonth.monthName}
                </p>
                <span className="font-mono text-xs font-bold text-moss tabular whitespace-nowrap block">
                  +{formatMoney(periodMetrics.bestMonth.balance)}€ neto
                </span>
              </>
            ) : (
              <p className="text-xs text-ink-muted mt-1">Sin datos</p>
            )}
          </div>
        </div>
      </div>

      {/* 2. GRÁFICO DE EVOLUCIÓN MULTIMES */}
      <div className="atelier-plate rounded-[24px] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
              Comparativa mensual · {selectedYear}
            </span>
            <h4 className="font-editorial text-2xl text-ink leading-tight">
              Evolución de Ingresos, Gastos y Ahorro
            </h4>
          </div>

          <div className="p-1 rounded-xl bg-recessed border border-line grid grid-cols-3 gap-1 w-full sm:w-auto">
            {[
              { id: 'flow', label: 'Flujo' },
              { id: 'bars', label: 'Barras' },
              { id: 'cumulative', label: 'Acumulado' }
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setChartType(c.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors touch-press ${
                  chartType === c.id ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[250px] sm:h-[320px] w-full">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-muted">
              <Clock className="w-4 h-4 animate-spin mr-2 text-ochre" />
              Calculando evolución de {selectedYear}...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'flow' ? (
                <AreaChart data={displayMonths} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="yrIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--accent-moss)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--accent-moss)" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="yrExpenses" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--accent-signal)" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="var(--accent-signal)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                  <XAxis dataKey="shortName" stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1000 * 10) / 10}k`} />
                  <Tooltip content={renderTooltip} />
                  <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="3 3" />
                  <Area type="monotone" dataKey="income" name="Ingresos" stroke="var(--accent-moss)" strokeWidth={2.5} fill="url(#yrIncome)" />
                  <Area type="monotone" dataKey="expenses" name="Gastos" stroke="var(--accent-signal)" strokeWidth={2.5} fill="url(#yrExpenses)" />
                  <Line type="monotone" dataKey="balance" name="Neto" stroke="var(--accent-cobalt)" strokeWidth={2.5} dot={{ r: 3.5, fill: 'var(--accent-cobalt)' }} />
                </AreaChart>
              ) : chartType === 'bars' ? (
                <BarChart data={displayMonths} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                  <XAxis dataKey="shortName" stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1000 * 10) / 10}k`} />
                  <Tooltip content={renderTooltip} />
                  <Bar dataKey="income" name="Ingresos" fill="var(--accent-moss)" radius={[5, 5, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="expenses" name="Gastos" fill="var(--accent-signal)" radius={[5, 5, 0, 0]} maxBarSize={24} />
                </BarChart>
              ) : (
                <AreaChart data={displayMonths} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="yrCumul" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--accent-ochre)" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="var(--accent-ochre)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                  <XAxis dataKey="shortName" stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1000 * 10) / 10}k`} />
                  <Tooltip content={renderTooltip} />
                  <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="3 3" />
                  <Area type="monotone" dataKey="cumulativeSavings" name="Acumulado" stroke="var(--accent-ochre)" strokeWidth={2.5} fill="url(#yrCumul)" />
                </AreaChart>
              )}
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 3. AGRUPADOS Y DESGLOSES DEL PERÍODO SELECCIONADO */}
      <FinanceBreakdownsPanel
        items={periodItems}
        accounts={accounts}
        periodLabel={`${activePeriodLabel} ${selectedYear}`}
        onEditItem={onEditItem}
      />

      {/* 4. CUADRÍCULA DEL CALENDARIO POR MESES (TOCA UN MES PARA IR A SUS DÍAS) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-ochre" />
            <h4 className="font-editorial text-2xl text-ink">
              Mes a mes ({displayMonths.length})
            </h4>
          </div>
          <span className="text-xs text-ink-muted">
            Toca cualquier mes para abrir su calendario por días
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 animate-pulse">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-48 rounded-[22px] bg-plate border border-line" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {displayMonths.map((m) => {
              const isCurrent = m.month === currentMonthKey;
              const isViewing = m.month === currentMonth;
              const isPositive = m.balance >= 0;

              return (
                <div
                  key={m.month}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectMonth?.(m.month)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMonth?.(m.month);
                    }
                  }}
                  className={`atelier-plate rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-3.5 cursor-pointer transition-all hover:border-line-strong touch-press ${
                    isCurrent
                      ? 'ring-2 ring-signal/40 border-signal'
                      : isViewing
                      ? 'ring-2 ring-ink/20 border-ink'
                      : ''
                  }`}
                >
                  <div className="space-y-3">
                    {/* Cabecera mes */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h5 className="font-editorial text-2xl text-ink leading-none">
                          {m.monthName}
                        </h5>
                        {isCurrent && (
                          <span className="font-mono text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-signal text-[#FAF8F3]">
                            Actual
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted whitespace-nowrap">
                        {m.itemsCount} movs.
                      </span>
                    </div>

                    {/* Ingresos, Gastos y Neto completos */}
                    <div className="space-y-1.5 font-mono text-xs tabular">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-secondary">Ingresos</span>
                        <span className="font-bold text-moss whitespace-nowrap">+{formatMoney(m.income)}€</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-secondary">Gastos</span>
                        <span className="font-bold text-signal whitespace-nowrap">-{formatMoney(m.expenses)}€</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span>Fijos / Puntuales</span>
                        <span className="whitespace-nowrap">
                          {formatMoney(m.fixedExpenses)}€ / {formatMoney(m.punctualExpenses)}€
                        </span>
                      </div>
                    </div>

                    {/* Saldo neto del mes */}
                    <div
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                        isPositive
                          ? 'bg-moss-soft border-moss/25 text-moss'
                          : 'bg-signal-soft border-signal/25 text-signal'
                      }`}
                    >
                      <span className="text-xs font-bold">Saldo Neto</span>
                      <span className="font-mono text-sm sm:text-base font-bold tabular whitespace-nowrap">
                        {isPositive ? '+' : ''}{formatMoney(m.balance)}€
                      </span>
                    </div>

                    {/* Hitos completos sin truncar */}
                    {m.highlights && m.highlights.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.highlights.slice(0, 3).map((h, idx) => (
                          <span
                            key={`${m.month}-hl-${idx}`}
                            className={`font-mono text-[10.5px] px-2 py-1 rounded-lg border leading-snug ${
                              h.type === 'ingreso'
                                ? 'bg-ochre-soft border-ochre/30 text-ochre font-bold'
                                : 'bg-recessed border-line text-ink-secondary'
                            }`}
                          >
                            {h.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-line flex items-center justify-between gap-2 text-xs font-semibold text-ink">
                    <span className="font-mono text-[11px] text-ink-muted">
                      Acum. {m.cumulativeSavings >= 0 ? '+' : ''}{formatMoney(m.cumulativeSavings)}€
                    </span>
                    <span className="inline-flex items-center gap-1 text-cobalt font-bold whitespace-nowrap">
                      Ver días <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
