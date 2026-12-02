import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Landmark,
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  Layers,
  TrendingUp,
  Check,
  Clock,
  CalendarDays,
  ListFilter,
  BarChart3,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
  PieChart as PieChartIcon
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import FinanceCalendar from '../components/finance/FinanceCalendar';
import { notify } from '../components/feedback/feedback';
import { formatMoney, parseEuro, getLocalMonthKey, round2 } from '../utils/format';

const AddExpenseModal = React.lazy(() => import('../components/finance/AddExpenseModal'));
const AdjustMonthModal = React.lazy(() => import('../components/finance/AdjustMonthModal'));
const IncomeManager = React.lazy(() => import('../components/finance/IncomeManager'));
const ExpensesManager = React.lazy(() => import('../components/finance/ExpensesManager'));
const LoansManager = React.lazy(() => import('../components/finance/LoansManager'));
const BankCardsCarousel = React.lazy(() => import('../components/finance/BankCardsCarousel'));
const TransferModal = React.lazy(() => import('../components/finance/TransferModal'));

const CHART_PALETTE = [
  'var(--accent-signal)',
  'var(--accent-ochre)',
  'var(--accent-cobalt)',
  'var(--accent-plum)',
  'var(--accent-moss)',
  '#7A756B'
];

function FinanceView({ api, onRefreshDashboard, refreshKey, deepLink = null }) {
  const [currentMonth, setCurrentMonth] = useState(() => getLocalMonthKey());
  const [monthData, setMonthData] = useState(null);
  const [loading, setLoading] = useState(true);

  // 4 pestañas principales: 'calendar' | 'incomes' | 'expenses' | 'loans'
  const [activeTab, setActiveTab] = useState('calendar');
  const [expensesSubTab, setExpensesSubTab] = useState('all');
  const [expensesSubTabNonce, setExpensesSubTabNonce] = useState(0);

  // Selector único plano en Previsión & Cuentas (Calendario por defecto para lectura inmediata)
  const [overviewMode, setOverviewMode] = useState('grid'); // 'grid' | 'feed' | 'year'

  // Filtro de cuenta bancaria y categoría en agenda
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [agendaTypeFilter, setAgendaTypeFilter] = useState('all'); // 'all' | 'income' | 'expense' | 'pending'
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState(null);

  // Modales
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalConfig, setAddModalConfig] = useState({
    mode: 'recurring',
    category: 'Vivienda',
    type: 'gasto',
    title: '',
    frequency: 'mensual',
    dayOfMonth: 1,
    monthOfYear: 1
  });
  const [adjustModalItem, setAdjustModalItem] = useState(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);

  useEffect(() => {
    if (!deepLink?.tab) return;
    setActiveTab(deepLink.tab);
    if (deepLink.subTab) {
      setExpensesSubTab(deepLink.subTab);
      setExpensesSubTabNonce(deepLink.nonce || Date.now());
    }
  }, [deepLink]);

  const loadMonthData = useCallback(async (monthKey) => {
    try {
      setLoading(true);
      const data = await api.getMonthFinance(monthKey);
      setMonthData(data);
    } catch (err) {
      notify.error(err.message || 'Error cargando finanzas');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadMonthData(currentMonth);
    const handleSync = () => {
      if (document.visibilityState === 'visible') {
        loadMonthData(currentMonth);
      }
    };
    document.addEventListener('visibilitychange', handleSync);
    return () => document.removeEventListener('visibilitychange', handleSync);
  }, [currentMonth, loadMonthData, refreshKey]);

  const handlePrevMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const date = new Date(y, m - 2, 1);
    setCurrentMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const date = new Date(y, m, 1);
    setCurrentMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleCurrentMonth = () => {
    setCurrentMonth(getLocalMonthKey());
  };

  const handleTogglePaid = async (item) => {
    try {
      const newPaid = !item.paid;
      await api.togglePaymentStatus(currentMonth, item.id, newPaid);
      const verb = item.type === 'ingreso' ? (newPaid ? 'cobrado' : 'pendiente') : (newPaid ? 'pagado' : 'pendiente');
      notify.success(`«${item.title}» marcado como ${verb}`);
      loadMonthData(currentMonth);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error actualizando estado');
    }
  };

  const handleRemoveOverride = async (overrideId) => {
    try {
      await api.deleteMonthOverride(overrideId);
      notify.info('Excepción mensual restaurada');
      loadMonthData(currentMonth);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error eliminando excepción');
    }
  };

  const handleDeleteTx = async (itemOrId, mode = 'all') => {
    const id = typeof itemOrId === 'object' && itemOrId !== null ? itemOrId.id : itemOrId;
    const item = typeof itemOrId === 'object' && itemOrId !== null ? itemOrId : null;

    try {
      if (mode === 'restore') {
        await api.deleteMonthOverride(item?.overrideId || id);
      } else if (mode === 'this_month') {
        await api.excludeTransactionFromMonth(id, currentMonth);
      } else {
        await api.deleteFinanceTransaction(id);
      }
      await loadMonthData(currentMonth);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error('Error al eliminar: ' + (err.message || 'Error desconocido'));
    }
  };

  const handleMoveItemDay = async (itemId, targetDay) => {
    try {
      await api.moveTransactionDay(itemId, targetDay, currentMonth);
      await loadMonthData(currentMonth);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error moviendo movimiento');
    }
  };

  const handleQuickAddTx = async ({ title, amount, type, dayOfMonth, frequency, category }) => {
    const isIncome = type === 'ingreso';
    const cleanAmount = parseEuro(amount, 0);
    await api.addFinanceTransaction({
      title: title.trim(),
      amount: cleanAmount,
      type: isIncome ? 'ingreso' : 'gasto',
      category: category || (isIncome ? 'Nómina' : 'General'),
      frequency: frequency || 'puntual',
      dayOfMonth: Number(dayOfMonth) || 1,
      startDate: currentMonth,
      initialPaid: false
    });
    await loadMonthData(currentMonth);
    onRefreshDashboard?.();
  };

  const handleUpdateAccountBalance = async (accId, newBalance) => {
    await api.updateBankAccount(accId, { balance: newBalance });
    await loadMonthData(currentMonth);
    onRefreshDashboard?.();
  };

  const handleTransferSubmit = async (transferData) => {
    await api.transferBetweenAccounts(transferData);
    await loadMonthData(currentMonth);
    onRefreshDashboard?.();
  };

  const formattedMonthLabel = useMemo(() => {
    const [y, m] = currentMonth.split('-');
    const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
    return date.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  }, [currentMonth]);

  const totalIncome = monthData?.totalIncome || 0;
  const totalExpenses = monthData?.totalExpenses || 0;
  const paidIncome = monthData?.paidIncome || 0;
  const paidExpenses = monthData?.paidExpenses || 0;
  const projectedBalance = monthData?.projectedBalance || 0;
  const pendingExpensesTotal = monthData?.pendingExpensesTotal || 0;
  const pendingExpensesCount = monthData?.pendingExpensesCount || 0;
  const accountsSummary = monthData?.accountsSummary || [];
  const categoryList = monthData?.categoryList || [];
  const dailyCashflowSeries = monthData?.dailyCashflowSeries || [];
  const defaultAccountId = accountsSummary.find((a) => a.isDefault)?.id || accountsSummary[0]?.id || 'acc-sabadell';
  const totalCashBalance =
    monthData?.totalCashBalance ??
    accountsSummary.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

  const savingsRate = totalIncome > 0 ? Math.round((projectedBalance / totalIncome) * 100) : 0;

  const extraPaysThisMonth = useMemo(
    () => (monthData?.items || []).filter((i) => i.isExtraPay),
    [monthData]
  );

  const filteredItems = useMemo(() => {
    let items = monthData?.items || [];
    if (selectedAccountId) {
      items = items.filter((i) => i.accountId === selectedAccountId || (!i.accountId && selectedAccountId === defaultAccountId));
    }
    if (selectedCategoryFilter) {
      items = items.filter((i) => i.category === selectedCategoryFilter);
    }
    if (agendaTypeFilter === 'income') return items.filter((i) => i.type === 'ingreso');
    if (agendaTypeFilter === 'expense') return items.filter((i) => i.type === 'gasto');
    if (agendaTypeFilter === 'pending') return items.filter((i) => !i.paid);
    return items;
  }, [monthData, selectedAccountId, defaultAccountId, selectedCategoryFilter, agendaTypeFilter]);

  const upcoming7DaysItems = useMemo(() => {
    const raw = monthData?.upcoming7Days || [];
    if (!selectedAccountId) return raw;
    return raw.filter((i) => i.accountId === selectedAccountId || (!i.accountId && selectedAccountId === defaultAccountId));
  }, [monthData, selectedAccountId, defaultAccountId]);

  const selectedAccountObj = accountsSummary.find((a) => a.id === selectedAccountId);

  // Datos para el Donut de categorías (agrupando a partir de la 5ª en "Otros")
  const donutData = useMemo(() => {
    if (categoryList.length <= 5) return categoryList;
    const top = categoryList.slice(0, 5);
    const restAmt = round2(categoryList.slice(5).reduce((s, c) => s + (Number(c.amount) || 0), 0));
    const restPct = totalExpenses > 0 ? Math.round((restAmt / totalExpenses) * 100) : 0;
    return [...top, { name: 'Otras categorías', amount: restAmt, percentage: restPct }];
  }, [categoryList, totalExpenses]);

  return (
    <div className="space-y-5">
      {/* 1. CABECERA + SELECTOR MENSUAL TÁCTIL */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-muted">
            Módulo 03 · Tesorería, Nóminas y Calendario
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight mt-0.5">
            Economía Doméstica
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="p-1 rounded-2xl bg-plate border border-line flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-elevated text-ink flex items-center justify-center touch-press"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleCurrentMonth}
              className="min-h-[44px] px-3.5 text-center min-w-[140px] touch-press"
              title="Volver al mes actual"
            >
              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ochre font-bold block">
                Periodo activo
              </span>
              <span className="text-xs sm:text-sm font-bold text-ink capitalize">
                {formattedMonthLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNextMonth}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-elevated text-ink flex items-center justify-center touch-press"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddModalConfig({
                mode: 'recurring',
                category: 'Vivienda',
                type: 'gasto',
                title: '',
                frequency: 'mensual',
                dayOfMonth: 1,
                monthOfYear: 1
              });
              setAddModalOpen(true);
            }}
            className="min-h-[52px] px-5 rounded-2xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center gap-2 touch-press"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Nuevo</span>
          </button>
        </div>
      </div>

      {/* 2. PESTAÑAS PRINCIPALES DE ECONOMÍA */}
      <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1 overflow-x-auto no-scrollbar">
        {[
          { id: 'calendar', label: 'Resumen & Calendario', icon: CalendarIcon, accent: 'text-ochre' },
          { id: 'incomes', label: 'Nóminas & Extras', icon: TrendingUp, accent: 'text-moss' },
          { id: 'expenses', label: 'Gastos & Apple Pay', icon: Layers, accent: 'text-signal' },
          { id: 'loans', label: 'Hipoteca & Préstamos', icon: Landmark, accent: 'text-plum' }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-shrink-0 transition-all touch-press ${
                active
                  ? 'bg-plate text-ink border border-line-strong shadow-plate'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? tab.accent : ''}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. PESTAÑA 1: RESUMEN, GRÁFICOS, CUENTAS Y CALENDARIO */}
      {activeTab === 'calendar' && (
        <div className="space-y-5">
          {/* COCKPIT PRINCIPAL: 4 KPIs de Tesorería */}
          <div className="atelier-plate rounded-[24px] overflow-hidden">
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line">
              <div>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted block">
                  Liquidez Total ({accountsSummary.length} cuentas)
                </span>
                <div className="flex items-baseline gap-3 flex-wrap mt-1">
                  <p className="font-mono text-3xl sm:text-4xl md:text-[42px] font-bold text-ink tabular tracking-tight">
                    {formatMoney(totalCashBalance)}€
                  </p>
                  {extraPaysThisMonth.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-ochre-soft text-ochre border border-ochre/30">
                      <Sparkles className="w-3.5 h-3.5" />
                      Mes con {extraPaysThisMonth.length} paga{extraPaysThisMonth.length > 1 ? 's' : ''} extra (+{formatMoney(extraPaysThisMonth.reduce((s, e) => s + (Number(e.amount) || 0), 0))}€)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`font-mono text-xs font-bold px-3 py-2 rounded-xl border ${
                    savingsRate >= 20
                      ? 'bg-moss-soft text-moss border-moss/30'
                      : savingsRate >= 0
                      ? 'bg-ochre-soft text-ochre border-ochre/30'
                      : 'bg-signal-soft text-signal border-signal/30'
                  }`}
                >
                  Ahorro {savingsRate}%
                </span>
                <span
                  className={`font-mono text-xs font-bold px-3 py-2 rounded-xl border ${
                    pendingExpensesCount === 0
                      ? 'bg-moss-soft text-moss border-moss/30'
                      : 'bg-recessed text-ink-secondary border-line'
                  }`}
                >
                  {pendingExpensesCount === 0 ? 'Todo liquidado' : `${pendingExpensesCount} pendientes`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-line">
              <div className="p-4 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-moss font-bold flex items-center gap-1">
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  Ingresos Mes
                </span>
                <p className="font-mono text-xl sm:text-2xl font-bold text-moss tabular mt-1">
                  +{formatMoney(totalIncome)}€
                </p>
                <span className="font-mono text-[11px] text-ink-muted tabular">
                  Cobrado: +{formatMoney(paidIncome)}€
                </span>
              </div>

              <div className="p-4 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-signal font-bold flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Gastos Mes
                </span>
                <p className="font-mono text-xl sm:text-2xl font-bold text-signal tabular mt-1">
                  -{formatMoney(totalExpenses)}€
                </p>
                <span className="font-mono text-[11px] text-ink-muted tabular">
                  Pagado: -{formatMoney(paidExpenses)}€
                </span>
              </div>

              <div className="p-4 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ochre font-bold block">
                  Por Cargar
                </span>
                <p className="font-mono text-xl sm:text-2xl font-bold text-ochre tabular mt-1">
                  -{formatMoney(pendingExpensesTotal)}€
                </p>
                <span className="text-[11px] text-ink-muted">Recibos pendientes</span>
              </div>

              <div className="p-4 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-cobalt font-bold block">
                  Balance Neto
                </span>
                <p className={`font-mono text-xl sm:text-2xl font-bold tabular mt-1 ${projectedBalance >= 0 ? 'text-moss' : 'text-signal'}`}>
                  {projectedBalance >= 0 ? `+${formatMoney(projectedBalance)}€` : `${formatMoney(projectedBalance)}€`}
                </p>
                <span className="text-[11px] text-ink-muted">Previsión fin de mes</span>
              </div>
            </div>
          </div>

          {/* GRÁFICOS INTERACTIVOS DEL MES (Flujo Diario + Donut de Categorías) */}
          {monthData && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Gráfico 1: Curva de flujo acumulado día a día */}
              <div className="lg:col-span-7 atelier-plate rounded-[24px] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
                      Evolución diaria · {formattedMonthLabel}
                    </span>
                    <h3 className="font-editorial text-2xl text-ink leading-tight">
                      Flujo de caja acumulado (días 1–{monthData.daysInMonth})
                    </h3>
                  </div>
                </div>

                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyCashflowSeries} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                      <defs>
                        <linearGradient id="cashflowGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--accent-moss)" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="var(--accent-moss)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                      <XAxis dataKey="day" stroke="var(--ink-muted)" fontSize={11} tickLine={false} axisLine={false} interval={4} />
                      <YAxis
                        stroke="var(--ink-muted)"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => `${Math.round(v / 1000 * 10) / 10}k`}
                      />
                      <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="3 3" />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const pt = payload[0].payload;
                          return (
                            <div className="atelier-elevated p-3 rounded-xl text-xs space-y-1 min-w-[165px]">
                              <p className="font-bold text-ink">Día {pt.day}</p>
                              {pt.income > 0 && (
                                <p className="font-mono text-moss flex justify-between">
                                  <span>Ingresos:</span>
                                  <strong>+{formatMoney(pt.income)}€</strong>
                                </p>
                              )}
                              {pt.expenses > 0 && (
                                <p className="font-mono text-signal flex justify-between">
                                  <span>Gastos:</span>
                                  <strong>-{formatMoney(pt.expenses)}€</strong>
                                </p>
                              )}
                              <p className="font-mono text-ink font-bold pt-1 border-t border-line flex justify-between">
                                <span>Acumulado:</span>
                                <span>{pt.netCumulative >= 0 ? '+' : ''}{formatMoney(pt.netCumulative)}€</span>
                              </p>
                            </div>
                          );
                        }}
                      />
                      <Area
                        type="stepAfter"
                        dataKey="netCumulative"
                        stroke="var(--accent-moss)"
                        strokeWidth={2.5}
                        fill="url(#cashflowGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Gráfico 2: Donut de Gastos por Categoría */}
              <div className="lg:col-span-5 atelier-plate rounded-[24px] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
                      Reparto del gasto
                    </span>
                    <h3 className="font-editorial text-2xl text-ink leading-tight">
                      Categorías del mes
                    </h3>
                  </div>
                  {selectedCategoryFilter && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryFilter(null)}
                      className="text-xs font-semibold text-signal flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      Limpiar
                    </button>
                  )}
                </div>

                {donutData.length === 0 ? (
                  <div className="h-44 flex items-center justify-center text-xs text-ink-muted">
                    <PieChartIcon className="w-5 h-5 mr-2 opacity-50" />
                    Sin gastos registrados en {formattedMonthLabel}
                  </div>
                ) : (
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5 h-44 relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={donutData}
                            dataKey="amount"
                            nameKey="name"
                            innerRadius={44}
                            outerRadius={66}
                            paddingAngle={2}
                            stroke="var(--bg-plate)"
                            strokeWidth={2}
                          >
                            {donutData.map((entry, idx) => (
                              <Cell key={entry.name} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val) => [`-${formatMoney(val)}€`, 'Gasto']}
                            contentStyle={{
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border-strong)',
                              borderRadius: '12px',
                              fontSize: '12px',
                              color: 'var(--ink-primary)'
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="font-mono text-[9.5px] uppercase text-ink-muted">Ahorro</span>
                        <span className={`font-mono text-base font-bold tabular ${savingsRate >= 0 ? 'text-moss' : 'text-signal'}`}>
                          {savingsRate}%
                        </span>
                      </div>
                    </div>

                    <div className="col-span-7 space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
                      {donutData.map((cat, idx) => {
                        const isSelected = selectedCategoryFilter === cat.name;
                        return (
                          <button
                            key={cat.name}
                            type="button"
                            onClick={() => {
                              if (cat.name === 'Otras categorías') return;
                              setSelectedCategoryFilter(isSelected ? null : cat.name);
                              setOverviewMode('feed');
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left transition-colors ${
                              isSelected ? 'bg-signal-soft text-ink font-bold' : 'hover:bg-recessed/70 text-ink-secondary'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                                style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                              />
                              <span className="truncate font-medium text-ink">{cat.name}</span>
                            </span>
                            <span className="font-mono font-bold text-ink tabular flex-shrink-0">
                              {cat.percentage}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TARJETAS BANCARIAS */}
          <React.Suspense fallback={<div className="h-40 rounded-3xl bg-plate border border-line animate-pulse" />}>
            <BankCardsCarousel
              accounts={accountsSummary}
              selectedAccountId={selectedAccountId}
              onSelectAccount={(accId) => setSelectedAccountId(accId)}
              onOpenTransfer={() => setTransferModalOpen(true)}
              onUpdateAccountBalance={handleUpdateAccountBalance}
            />
          </React.Suspense>

          {/* SELECTOR ÚNICO PLANO: CALENDARIO | AGENDA | EVOLUCIÓN ANUAL */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1 w-full sm:w-auto overflow-x-auto no-scrollbar">
              {[
                { id: 'grid', label: 'Calendario', icon: CalendarDays },
                { id: 'feed', label: `Agenda (${filteredItems.length})`, icon: Clock },
                { id: 'year', label: 'Evolución Anual', icon: BarChart3 }
              ].map((m) => {
                const Icon = m.icon;
                const active = overviewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOverviewMode(m.id)}
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 flex-1 sm:flex-initial whitespace-nowrap transition-all touch-press ${
                      active ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {(selectedAccountId || selectedCategoryFilter) && (
              <div className="flex items-center gap-2 flex-wrap">
                {selectedAccountId && (
                  <span className="text-xs font-semibold text-ink bg-ochre-soft border border-ochre/30 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                    <ListFilter className="w-3.5 h-3.5 text-ochre" />
                    {selectedAccountObj?.name || 'Cuenta'}
                  </span>
                )}
                {selectedCategoryFilter && (
                  <span className="text-xs font-semibold text-ink bg-signal-soft border border-signal/30 px-3 py-1.5 rounded-xl">
                    {selectedCategoryFilter}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAccountId(null);
                    setSelectedCategoryFilter(null);
                  }}
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                  aria-label="Limpiar filtros"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* SUB-VISTA CALENDARIO O EVOLUCIÓN ANUAL */}
          {(overviewMode === 'grid' || overviewMode === 'year') && (
            <div className={overviewMode === 'year' ? 'atelier-adapt' : ''}>
              {monthData ? (
                <FinanceCalendar
                  api={api}
                  monthData={monthData}
                  currentMonth={currentMonth}
                  selectedAccountId={selectedAccountId}
                  externalViewMode={overviewMode === 'year' ? 'month' : 'grid'}
                  onSelectMonth={(m) => {
                    setCurrentMonth(m);
                    setOverviewMode('grid');
                  }}
                  onTogglePaid={handleTogglePaid}
                  onMoveItemDay={handleMoveItemDay}
                  onQuickAddTx={handleQuickAddTx}
                  onEditItem={(item) => setAdjustModalItem(item)}
                />
              ) : (
                <div className="atelier-plate p-10 rounded-3xl text-center text-sm text-ink-muted animate-pulse">
                  Cargando calendario...
                </div>
              )}
            </div>
          )}

          {/* SUB-VISTA AGENDA DEL MES (SIN TACHAR MARCADOS + CLARA DISTINCIÓN INGRESO/GASTO) */}
          {overviewMode === 'feed' && (
            <div className="space-y-4">
              {/* Filtros rápidos de Agenda */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'income', label: 'Ingresos (+€)', dot: 'bg-moss' },
                  { id: 'expense', label: 'Gastos (-€)', dot: 'bg-signal' },
                  { id: 'pending', label: 'Pendientes', dot: 'bg-ochre' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAgendaTypeFilter(f.id)}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border flex-shrink-0 touch-press ${
                      agendaTypeFilter === f.id
                        ? 'bg-ink text-plate border-ink'
                        : 'bg-plate text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    {f.dot && <span className={`w-2 h-2 rounded-full ${f.dot}`} />}
                    <span>{f.label}</span>
                  </button>
                ))}
              </div>

              {upcoming7DaysItems.length > 0 && agendaTypeFilter === 'all' && !selectedCategoryFilter && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
                      Próximos 7 días (recibos pendientes)
                    </span>
                    <span className="font-mono text-xs font-bold text-signal tabular">
                      -{formatMoney(upcoming7DaysItems.reduce((s, i) => s + (Number(i.amount) || 0), 0))}€
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {upcoming7DaysItems.map((item) => (
                      <div
                        key={`up-${item.id}`}
                        onClick={() => setAdjustModalItem(item)}
                        className="atelier-plate p-3.5 rounded-2xl border-l-[4px] border-l-signal hover:border-line-strong cursor-pointer flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePaid(item);
                            }}
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border-2 transition-colors flex-shrink-0 touch-press ${
                              item.paid
                                ? 'bg-ink border-ink text-plate'
                                : 'bg-recessed border-line-strong text-transparent hover:border-ochre'
                            }`}
                            aria-label="Marcar como pagado"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                          </button>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">{item.title}</p>
                            <p className="font-mono text-[11px] text-ink-muted truncate">
                              Día {item.dayOfMonth} · {item.bankName || item.category}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold text-signal tabular flex-shrink-0">
                          -{formatMoney(item.amount)}€
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {loading && !monthData ? (
                <div className="h-48 rounded-2xl bg-plate border border-line animate-pulse" />
              ) : filteredItems.length === 0 ? (
                <div className="atelier-plate p-8 rounded-2xl text-center text-sm text-ink-muted">
                  No hay movimientos con los filtros actuales.
                </div>
              ) : (
                <div className="atelier-plate rounded-[22px] divide-y divide-line overflow-hidden">
                  {filteredItems.map((item) => {
                    const isIncome = item.type === 'ingreso';
                    return (
                      <div
                        key={`feed-${item.id}`}
                        onClick={() => setAdjustModalItem(item)}
                        className={`px-3.5 sm:px-5 py-3.5 border-l-[4px] hover:bg-recessed/45 cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                          isIncome
                            ? item.isExtraPay
                              ? 'border-l-ochre'
                              : 'border-l-moss'
                            : 'border-l-signal'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePaid(item);
                            }}
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border-2 transition-colors flex-shrink-0 touch-press ${
                              item.paid
                                ? isIncome
                                  ? 'bg-moss border-moss text-[#FAF8F3]'
                                  : 'bg-ink border-ink text-plate'
                                : 'bg-recessed border-line-strong text-transparent hover:border-ochre'
                            }`}
                            aria-label={item.paid ? `Desmarcar ${item.title}` : `Marcar ${item.title} como liquidado`}
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {/* NUNCA tachado: siempre 100% nítido y legible */}
                              <p className="text-sm font-bold text-ink truncate">
                                {item.title}
                              </p>
                              {item.isExtraPay && (
                                <span className="font-mono text-[9.5px] uppercase font-bold px-1.5 py-0.5 rounded bg-ochre-soft text-ochre">
                                  Paga Extra
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-ink-muted flex-wrap mt-0.5">
                              <span className="font-mono tabular">Día {item.dayOfMonth}</span>
                              <span>·</span>
                              <span>{item.category}</span>
                              {item.bankName && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono text-[10.5px] text-cobalt font-semibold">
                                    {item.bankName}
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
                                <span className="font-mono font-semibold text-ochre">Pendiente</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span className={`font-mono text-sm sm:text-base font-bold tabular flex-shrink-0 ${isIncome ? 'text-moss' : 'text-signal'}`}>
                          {isIncome ? '+' : '-'}{formatMoney(item.amount)}€
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 2: NÓMINAS & PAGAS EXTRA */}
      {activeTab === 'incomes' && (
        <React.Suspense fallback={<div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />}>
          <IncomeManager
            api={api}
            currentMonth={currentMonth}
            onDataChanged={() => {
              loadMonthData(currentMonth);
              onRefreshDashboard?.();
            }}
          />
        </React.Suspense>
      )}

      {/* PESTAÑA 3: GASTOS & APPLE PAY */}
      {activeTab === 'expenses' && (
        <React.Suspense fallback={<div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />}>
          <ExpensesManager
            api={api}
            currentMonth={currentMonth}
            initialSubTab={expensesSubTab}
            subTabNonce={expensesSubTabNonce}
            onDataChanged={() => {
              loadMonthData(currentMonth);
              onRefreshDashboard?.();
            }}
          />
        </React.Suspense>
      )}

      {/* PESTAÑA 4: HIPOTECA & PRÉSTAMOS */}
      {activeTab === 'loans' && (
        <React.Suspense fallback={<div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />}>
          <LoansManager
            api={api}
            onRefresh={() => {
              loadMonthData(currentMonth);
              onRefreshDashboard?.();
            }}
          />
        </React.Suspense>
      )}

      {/* MODALES */}
      {addModalOpen && (
        <React.Suspense fallback={null}>
          <AddExpenseModal
            isOpen={true}
            onClose={() => setAddModalOpen(false)}
            api={api}
            currentMonth={currentMonth}
            initialMode={addModalConfig.mode}
            initialCategory={addModalConfig.category}
            initialType={addModalConfig.type}
            initialTitle={addModalConfig.title}
            initialFrequency={addModalConfig.frequency}
            initialMonthOfYear={addModalConfig.monthOfYear}
            initialDay={addModalConfig.dayOfMonth}
            onCreated={() => {
              loadMonthData(currentMonth);
              onRefreshDashboard?.();
            }}
          />
        </React.Suspense>
      )}

      {adjustModalItem && (
        <React.Suspense fallback={null}>
          <AdjustMonthModal
            isOpen={true}
            onClose={() => setAdjustModalItem(null)}
            item={adjustModalItem}
            currentMonth={currentMonth}
            formattedMonthLabel={formattedMonthLabel}
            api={api}
            onSaved={() => {
              loadMonthData(currentMonth);
              onRefreshDashboard?.();
            }}
            onRemoveOverride={handleRemoveOverride}
            onDeleteItem={handleDeleteTx}
          />
        </React.Suspense>
      )}

      {transferModalOpen && (
        <React.Suspense fallback={null}>
          <TransferModal
            isOpen={true}
            onClose={() => setTransferModalOpen(false)}
            accounts={accountsSummary}
            onTransferSuccess={handleTransferSubmit}
          />
        </React.Suspense>
      )}
    </div>
  );
}

export default React.memo(FinanceView);
