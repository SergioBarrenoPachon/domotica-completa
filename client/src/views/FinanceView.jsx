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
  ArrowRightLeft,
  CheckCircle2,
  Sparkles,
  PieChart as PieChartIcon,
  Settings2,
  CreditCard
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
const AccountEditorModal = React.lazy(() => import('../components/finance/AccountEditorModal'));

const CHART_PALETTE = [
  'var(--accent-signal)',
  'var(--accent-ochre)',
  'var(--accent-cobalt)',
  'var(--accent-plum)',
  'var(--accent-moss)',
  '#7A756B'
];

function FinanceView({ api, onRefreshDashboard, refreshKey, deepLink = null, onOpenAi = null }) {
  const [currentMonth, setCurrentMonth] = useState(() => getLocalMonthKey());
  const [monthData, setMonthData] = useState(null);
  const [loading, setLoading] = useState(true);

  // 4 pestañas principales: 'calendar' | 'incomes' | 'expenses' | 'loans'
  const [activeTab, setActiveTab] = useState('calendar');
  const [expensesSubTab, setExpensesSubTab] = useState('all');
  const [expensesSubTabNonce, setExpensesSubTabNonce] = useState(0);

  // Selector único plano en Previsión & Cuentas (Calendario por defecto para lectura inmediata)
  const [overviewMode, setOverviewMode] = useState('grid'); // 'grid' | 'feed' | 'year'

  // Filtro de cuenta bancaria, tarjeta y categoría en agenda
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [selectedCardFilter, setSelectedCardFilter] = useState(null); // null | 'direct' | cardId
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
    monthOfYear: 1,
    accountId: ''
  });
  const [adjustModalItem, setAdjustModalItem] = useState(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [accountEditorState, setAccountEditorState] = useState({ open: false, account: null });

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

  const handleQuickAddTx = async ({ title, amount, type, dayOfMonth, frequency, category, accountId, cardId }) => {
    const isIncome = type === 'ingreso';
    const cleanAmount = parseEuro(amount, 0);
    const chosenAccId = accountId || selectedAccountId || defaultAccountId;
    const chosenAcc = accountsSummary.find((a) => a.id === chosenAccId);
    const chosenCard = cardId && chosenAcc?.cards?.find((c) => c.id === cardId);

    await api.addFinanceTransaction({
      title: title.trim(),
      amount: cleanAmount,
      type: isIncome ? 'ingreso' : 'gasto',
      category: category || (isIncome ? 'Nómina' : 'General'),
      frequency: frequency || 'puntual',
      dayOfMonth: Number(dayOfMonth) || 1,
      startDate: currentMonth,
      accountId: chosenAccId,
      bank: chosenAcc?.name || undefined,
      cardId: chosenCard?.id || null,
      cardName: chosenCard ? `${chosenCard.name}${chosenCard.last4 && chosenCard.last4 !== 'UpOne' && chosenCard.last4 !== 'Monedero' ? ` ··${chosenCard.last4}` : ''}` : undefined,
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

  const handleSaveAccount = async (payload) => {
    if (payload.id) {
      await api.updateBankAccount(payload.id, payload);
    } else {
      await api.addBankAccount(payload);
    }
    await loadMonthData(currentMonth);
    onRefreshDashboard?.();
  };

  const handleDeleteAccount = async (accId) => {
    await api.deleteBankAccount(accId);
    if (selectedAccountId === accId) {
      setSelectedAccountId(null);
      setSelectedCardFilter(null);
    }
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

  const accountsSummary = monthData?.accountsSummary || [];
  const monthTransfers = monthData?.monthTransfers || [];
  const defaultAccountId = accountsSummary.find((a) => a.isDefault)?.id || accountsSummary[0]?.id || 'acc-sabadell';
  const selectedAccountObj = accountsSummary.find((a) => a.id === selectedAccountId);

  // Ítems del mes filtrados por cuenta (y por tarjeta si hay una seleccionada) para recalcular Cockpit, Gráficos y Calendario
  const scopedAccountItems = useMemo(() => {
    const all = monthData?.items || [];
    if (!selectedAccountId) return all;
    let res = all.filter((i) => i.accountId === selectedAccountId || (!i.accountId && selectedAccountId === defaultAccountId));
    if (selectedCardFilter === 'direct') {
      res = res.filter((i) => !i.cardId);
    } else if (selectedCardFilter) {
      res = res.filter((i) => i.cardId === selectedCardFilter);
    }
    return res;
  }, [monthData, selectedAccountId, selectedCardFilter, defaultAccountId]);

  const scopeMetrics = useMemo(() => {
    const src = scopedAccountItems;
    const totalIncome = round2(src.filter((i) => i.type === 'ingreso').reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const totalExpenses = round2(src.filter((i) => i.type === 'gasto').reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const paidIncome = round2(src.filter((i) => i.type === 'ingreso' && i.paid).reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const paidExpenses = round2(src.filter((i) => i.type === 'gasto' && i.paid).reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const pendingList = src.filter((i) => i.type === 'gasto' && !i.paid);
    const pendingExpensesTotal = round2(pendingList.reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const projectedBalance = round2(totalIncome - totalExpenses);

    // Recalcular flujo diario para el ámbito seleccionado
    const daysInMonth = monthData?.daysInMonth || 30;
    const byDay = {};
    for (let d = 1; d <= daysInMonth; d++) byDay[d] = { day: d, income: 0, expenses: 0 };
    src.forEach((it) => {
      const d = byDay[it.dayOfMonth];
      if (!d) return;
      if (it.type === 'ingreso') d.income = round2(d.income + (Number(it.amount) || 0));
      else d.expenses = round2(d.expenses + (Number(it.amount) || 0));
    });
    let accNet = 0;
    const dailyCashflowSeries = [];
    for (let d = 1; d <= daysInMonth; d++) {
      accNet = round2(accNet + byDay[d].income - byDay[d].expenses);
      dailyCashflowSeries.push({ day: d, label: `${d}`, income: byDay[d].income, expenses: byDay[d].expenses, netCumulative: accNet });
    }

    // Recalcular reparto por categorías
    const catMap = {};
    src.filter((i) => i.type === 'gasto').forEach((i) => {
      const k = i.category || 'General';
      catMap[k] = round2((catMap[k] || 0) + (Number(i.amount) || 0));
    });
    const categoryList = Object.entries(catMap)
      .map(([name, amount]) => ({
        name,
        amount,
        percentage: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalIncome,
      totalExpenses,
      paidIncome,
      paidExpenses,
      projectedBalance,
      pendingExpensesTotal,
      pendingExpensesCount: pendingList.length,
      dailyCashflowSeries,
      categoryList
    };
  }, [scopedAccountItems, monthData]);

  const totalIncome = scopeMetrics.totalIncome;
  const totalExpenses = scopeMetrics.totalExpenses;
  const paidIncome = scopeMetrics.paidIncome;
  const paidExpenses = scopeMetrics.paidExpenses;
  const projectedBalance = scopeMetrics.projectedBalance;
  const pendingExpensesTotal = scopeMetrics.pendingExpensesTotal;
  const pendingExpensesCount = scopeMetrics.pendingExpensesCount;
  const categoryList = scopeMetrics.categoryList;
  const dailyCashflowSeries = scopeMetrics.dailyCashflowSeries;

  const totalCashBalance = selectedAccountObj
    ? round2(selectedAccountObj.balance || 0)
    : (monthData?.totalCashBalance ?? accountsSummary.reduce((sum, a) => sum + (Number(a.balance) || 0), 0));

  const savingsRate = totalIncome > 0 ? Math.round((projectedBalance / totalIncome) * 100) : 0;

  const extraPaysThisMonth = useMemo(
    () => scopedAccountItems.filter((i) => i.isExtraPay),
    [scopedAccountItems]
  );

  const filteredItems = useMemo(() => {
    let items = scopedAccountItems;
    if (selectedCategoryFilter) {
      items = items.filter((i) => i.category === selectedCategoryFilter);
    }
    if (agendaTypeFilter === 'income') return items.filter((i) => i.type === 'ingreso');
    if (agendaTypeFilter === 'expense') return items.filter((i) => i.type === 'gasto');
    if (agendaTypeFilter === 'pending') return items.filter((i) => !i.paid);
    return items;
  }, [scopedAccountItems, selectedCategoryFilter, agendaTypeFilter]);

  const upcoming7DaysItems = useMemo(() => {
    const raw = monthData?.upcoming7Days || [];
    if (!selectedAccountId) return raw;
    return raw.filter((i) => {
      const sameAcc = i.accountId === selectedAccountId || (!i.accountId && selectedAccountId === defaultAccountId);
      if (!sameAcc) return false;
      if (selectedCardFilter === 'direct') return !i.cardId;
      if (selectedCardFilter) return i.cardId === selectedCardFilter;
      return true;
    });
  }, [monthData, selectedAccountId, selectedCardFilter, defaultAccountId]);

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

          {onOpenAi && (
            <button
              type="button"
              onClick={onOpenAi}
              className="min-h-[52px] px-4 rounded-2xl bg-ochre-soft text-ochre border border-ochre/30 hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center gap-1.5 touch-press"
              title="Abrir Asistente IA con Gemini 3.5 Flash Lite"
            >
              <Sparkles className="w-4 h-4 stroke-[2.2]" />
              <span>IA</span>
            </button>
          )}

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
            <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line">
              <div>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted block">
                  {selectedAccountObj
                    ? `Saldo · ${selectedAccountObj.name}${selectedAccountObj.owner ? ` (${selectedAccountObj.owner})` : ''}`
                    : `Liquidez Total (${accountsSummary.length} cuentas)`}
                </span>
                <div className="flex items-baseline gap-3 flex-wrap mt-1">
                  <p className="font-mono text-[clamp(1.75rem,7vw,2.625rem)] font-bold text-ink tabular whitespace-nowrap tracking-tight">
                    {formatMoney(totalCashBalance)}€
                  </p>
                  {extraPaysThisMonth.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-ochre-soft text-ochre border border-ochre/30">
                      <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>Mes con {extraPaysThisMonth.length} paga{extraPaysThisMonth.length > 1 ? 's' : ''} extra (+{formatMoney(extraPaysThisMonth.reduce((s, e) => s + (Number(e.amount) || 0), 0))}€)</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`font-mono text-xs font-bold px-3 py-2 rounded-xl border whitespace-nowrap ${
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
                  className={`font-mono text-xs font-bold px-3 py-2 rounded-xl border whitespace-nowrap ${
                    pendingExpensesCount === 0
                      ? 'bg-moss-soft text-moss border-moss/30'
                      : 'bg-recessed text-ink-secondary border-line'
                  }`}
                >
                  {pendingExpensesCount === 0 ? 'Todo liquidado' : `${pendingExpensesCount} pendientes`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line">
              <div className="bg-plate p-3.5 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-moss font-bold flex items-center gap-1">
                  <ArrowDownLeft className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Ingresos Mes</span>
                </span>
                <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-moss tabular whitespace-nowrap mt-1">
                  +{formatMoney(totalIncome)}€
                </p>
                <span className="font-mono text-[11px] text-ink-muted tabular whitespace-nowrap block mt-0.5">
                  Cobrado: +{formatMoney(paidIncome)}€
                </span>
              </div>

              <div className="bg-plate p-3.5 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-signal font-bold flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Gastos Mes</span>
                </span>
                <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-signal tabular whitespace-nowrap mt-1">
                  -{formatMoney(totalExpenses)}€
                </p>
                <span className="font-mono text-[11px] text-ink-muted tabular whitespace-nowrap block mt-0.5">
                  Pagado: -{formatMoney(paidExpenses)}€
                </span>
              </div>

              <div className="bg-plate p-3.5 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ochre font-bold block">
                  Por Cargar
                </span>
                <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-ochre tabular whitespace-nowrap mt-1">
                  -{formatMoney(pendingExpensesTotal)}€
                </p>
                <span className="text-[11px] text-ink-muted block mt-0.5">Recibos pendientes</span>
              </div>

              <div className="bg-plate p-3.5 sm:p-5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt font-bold block">
                  Balance Neto
                </span>
                <p className={`font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold tabular whitespace-nowrap mt-1 ${projectedBalance >= 0 ? 'text-moss' : 'text-signal'}`}>
                  {projectedBalance >= 0 ? `+${formatMoney(projectedBalance)}€` : `${formatMoney(projectedBalance)}€`}
                </p>
                <span className="text-[11px] text-ink-muted block mt-0.5">Previsión fin de mes</span>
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
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    <div className="sm:col-span-5 h-44 relative">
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

                    <div className="sm:col-span-7 space-y-1.5 sm:max-h-48 sm:overflow-y-auto no-scrollbar">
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
                            className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs text-left transition-colors touch-press ${
                              isSelected ? 'bg-signal-soft text-ink font-bold' : 'hover:bg-recessed/70 text-ink-secondary'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                                style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                              />
                              <span className="font-medium text-ink leading-snug break-words">{cat.name}</span>
                            </span>
                            <span className="font-mono font-bold text-ink tabular whitespace-nowrap flex-shrink-0">
                              -{formatMoney(cat.amount)}€ <span className="text-ink-muted font-normal">({cat.percentage}%)</span>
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
              onSelectAccount={(accId) => {
                setSelectedAccountId(accId);
                setSelectedCardFilter(null);
              }}
              onOpenTransfer={() => setTransferModalOpen(true)}
              onUpdateAccountBalance={handleUpdateAccountBalance}
              onOpenAccountEditor={(acc) => setAccountEditorState({ open: true, account: acc })}
            />
          </React.Suspense>

          {/* PANEL TÁCTIL DE CUENTA SELECCIONADA (FILTRO POR TARJETA + ACCIONES RÁPIDAS) */}
          {selectedAccountObj && (
            <div className="atelier-plate rounded-[22px] p-4 sm:p-5 space-y-3 border-l-[4px]" style={{ borderLeftColor: selectedAccountObj.color || 'var(--accent-cobalt)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
                    Control de cuenta activa
                  </span>
                  <h4 className="font-editorial text-2xl text-ink leading-tight">
                    {selectedAccountObj.name}
                    {selectedAccountObj.iban ? ` · ${selectedAccountObj.iban}` : ''}
                  </h4>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAccountEditorState({ open: true, account: selectedAccountObj })}
                    className="min-h-[40px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-cobalt" />
                    <span>Editar cuenta / saldo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferModalOpen(true)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-moss" />
                    <span>Traspasar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddModalConfig({
                        mode: 'everyday',
                        category: selectedAccountObj.type === 'cheque_comida' ? 'Restaurantes & Bares' : 'Alimentación',
                        type: 'gasto',
                        title: '',
                        frequency: 'puntual',
                        dayOfMonth: new Date().getDate(),
                        monthOfYear: 1,
                        accountId: selectedAccountObj.id
                      });
                      setAddModalOpen(true);
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-ink text-plate text-xs font-semibold flex items-center gap-1.5 touch-press"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Apuntar en {selectedAccountObj.name}</span>
                  </button>
                </div>
              </div>

              {Array.isArray(selectedAccountObj.cards) && selectedAccountObj.cards.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCardFilter(null)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border flex-shrink-0 touch-press ${
                      selectedCardFilter === null
                        ? 'bg-ink text-plate border-ink'
                        : 'bg-recessed text-ink-secondary border-line'
                    }`}
                  >
                    Toda la cuenta
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCardFilter('direct')}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border flex-shrink-0 touch-press ${
                      selectedCardFilter === 'direct'
                        ? 'bg-ink text-plate border-ink'
                        : 'bg-recessed text-ink-secondary border-line'
                    }`}
                  >
                    Recibos y nóminas ({formatMoney(selectedAccountObj.directDebitSpent || 0)}€)
                  </button>
                  {selectedAccountObj.cards.map((c) => {
                    const stats = (selectedAccountObj.cardBreakdown || []).find((b) => b.cardId === c.id);
                    const active = selectedCardFilter === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCardFilter(active ? null : c.id)}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 flex-shrink-0 touch-press ${
                          active
                            ? 'bg-signal text-[#FAF8F3] border-signal'
                            : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>
                          {c.owner ? `${c.owner} ` : c.name}
                          {c.last4 && c.last4 !== 'UpOne' && c.last4 !== 'Monedero' ? `··${c.last4}` : ''}
                        </span>
                        {stats && (
                          <span className="font-mono text-[10.5px] opacity-85">
                            ({stats.count})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TRASPASOS Y RECARGAS DEL MES (movimientos internos reales) */}
          {monthTransfers.length > 0 && (
            <div className="atelier-plate rounded-[20px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-cobalt flex-shrink-0" />
                <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted font-bold">
                  Traspasos y recargas del mes ({monthTransfers.length})
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {monthTransfers.slice(0, 4).map((tr) => (
                  <span
                    key={tr.id}
                    className="font-mono text-[11px] px-2.5 py-1 rounded-lg bg-recessed border border-line text-ink-secondary"
                  >
                    {tr.date.slice(5)} · <strong className="text-ink">{tr.fromName}</strong> → <strong className="text-ink">{tr.toName}</strong> · <strong className="text-cobalt">{formatMoney(tr.amount)}€</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* SELECTOR ÚNICO PLANO: POR DÍAS | POR MESES | AGENDA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="p-1 rounded-2xl bg-recessed border border-line grid grid-cols-3 sm:flex items-center gap-1 w-full sm:w-auto">
              {[
                { id: 'grid', label: 'Por Días', icon: CalendarDays },
                { id: 'year', label: 'Por Meses', icon: BarChart3 },
                { id: 'feed', label: `Agenda (${filteredItems.length})`, icon: Clock }
              ].map((m) => {
                const Icon = m.icon;
                const active = overviewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOverviewMode(m.id)}
                    className={`min-h-[44px] px-2.5 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all touch-press ${
                      active ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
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
                    setSelectedCardFilter(null);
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

          {/* SUB-VISTA CALENDARIO POR DÍAS O POR MESES */}
          {(overviewMode === 'grid' || overviewMode === 'year') && (
            <div>
              {monthData ? (
                <FinanceCalendar
                  api={api}
                  monthData={monthData}
                  currentMonth={currentMonth}
                  selectedAccountId={selectedAccountId}
                  selectedCardFilter={selectedCardFilter}
                  externalViewMode={overviewMode === 'year' ? 'month' : 'grid'}
                  onSelectMonth={(m) => {
                    setCurrentMonth(m);
                    setOverviewMode('grid');
                  }}
                  onTogglePaid={handleTogglePaid}
                  onMoveItemDay={handleMoveItemDay}
                  onQuickAddTx={handleQuickAddTx}
                  onEditItem={(item) => setAdjustModalItem(item)}
                  onSelectCategory={(catName) => {
                    setSelectedCategoryFilter(catName);
                    setOverviewMode('feed');
                  }}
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
                            <p className="text-sm font-bold text-ink leading-snug break-words">{item.title}</p>
                            <p className="font-mono text-[11px] text-ink-muted mt-0.5">
                              Día {item.dayOfMonth} · {item.bankName || item.category}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold text-signal tabular whitespace-nowrap flex-shrink-0">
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

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {/* NUNCA tachado: siempre 100% nítido y legible */}
                              <p className="text-sm font-bold text-ink leading-snug break-words">
                                {item.title}
                              </p>
                              {item.isExtraPay && (
                                <span className="font-mono text-[9.5px] uppercase font-bold px-1.5 py-0.5 rounded bg-ochre-soft text-ochre whitespace-nowrap">
                                  Paga Extra
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted flex-wrap mt-1">
                              <span className="font-mono tabular">Día {item.dayOfMonth}</span>
                              <span>·</span>
                              <span>{item.category}</span>
                              {item.bankName && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono text-[10.5px] text-cobalt font-semibold">
                                    {item.bankName}
                                    {item.cardName && item.cardName !== item.bankName ? ` (${item.cardName})` : ''}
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

                        <span className={`font-mono text-sm sm:text-base font-bold tabular whitespace-nowrap flex-shrink-0 ${isIncome ? 'text-moss' : 'text-signal'}`}>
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
            accounts={accountsSummary}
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
            accounts={accountsSummary}
            currentMonth={currentMonth}
            initialMode={addModalConfig.mode}
            initialCategory={addModalConfig.category}
            initialType={addModalConfig.type}
            initialTitle={addModalConfig.title}
            initialFrequency={addModalConfig.frequency}
            initialMonthOfYear={addModalConfig.monthOfYear}
            initialDay={addModalConfig.dayOfMonth}
            initialAccountId={addModalConfig.accountId || selectedAccountId || ''}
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
            accounts={accountsSummary}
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

      {accountEditorState.open && (
        <React.Suspense fallback={null}>
          <AccountEditorModal
            isOpen={true}
            onClose={() => setAccountEditorState({ open: false, account: null })}
            account={accountEditorState.account}
            accounts={accountsSummary}
            onSaveAccount={handleSaveAccount}
            onDeleteAccount={handleDeleteAccount}
          />
        </React.Suspense>
      )}
    </div>
  );
}

export default React.memo(FinanceView);
