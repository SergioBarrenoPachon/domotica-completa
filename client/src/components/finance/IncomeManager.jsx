import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  Plus,
  Edit3,
  Trash2,
  Sparkles,
  Calendar,
  ArrowUpRight,
  Gift,
  SlidersHorizontal,
  Wand2,
  Check
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import Modal from '../Modal';
import { notify, confirmDialog } from '../feedback/feedback';
import { formatMoney, formatCompactMoney, parseEuro, getLocalISODate, round2 } from '../../utils/format';

const MONTHS = [
  { num: 1, short: 'Ene', full: 'Enero', suggestedExtra: 'Paga Extra Enero' },
  { num: 2, short: 'Feb', full: 'Febrero', suggestedExtra: 'Paga Extra Invierno' },
  { num: 3, short: 'Mar', full: 'Marzo', suggestedExtra: 'Paga Beneficios' },
  { num: 4, short: 'Abr', full: 'Abril', suggestedExtra: 'Paga Extra Primavera' },
  { num: 5, short: 'May', full: 'Mayo', suggestedExtra: 'Paga Extra Mayo' },
  { num: 6, short: 'Jun', full: 'Junio', suggestedExtra: 'Paga Extra Verano' },
  { num: 7, short: 'Jul', full: 'Julio', suggestedExtra: 'Paga Extra Verano' },
  { num: 8, short: 'Ago', full: 'Agosto', suggestedExtra: 'Paga Extra Agosto' },
  { num: 9, short: 'Sep', full: 'Septiembre', suggestedExtra: 'Paga Extra Septiembre' },
  { num: 10, short: 'Oct', full: 'Octubre', suggestedExtra: 'Paga Extra Otoño' },
  { num: 11, short: 'Nov', full: 'Noviembre', suggestedExtra: 'Paga Extra Noviembre' },
  { num: 12, short: 'Dic', full: 'Diciembre', suggestedExtra: 'Paga Extra Navidad' }
];

const PUNCTUAL_CATEGORIES = [
  'Devolución IRPF / Hacienda',
  'Intereses / Inversiones',
  'Ventas Segunda Mano',
  'Freelance / Extra',
  'Bonus / Gratificación',
  'Regalos / Familia',
  'Reembolsos',
  'Otros Ingresos'
];

function suggestExtraTitle(monthNum) {
  return MONTHS.find((m) => m.num === Number(monthNum))?.suggestedExtra || 'Paga Extra';
}

function isMismatchedExtraTitle(extra) {
  const title = (extra?.title || '').toLowerCase();
  const m = Number(extra?.month);
  if (title.includes('verano') && (m <= 4 || m >= 10)) return true;
  if (title.includes('navidad') && m !== 12 && m !== 11) return true;
  return false;
}

function getEffectiveSalaryForMonth(inc, year, monthNum) {
  const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;
  let amt = parseEuro(inc.amount, 0);
  if (Array.isArray(inc.rateSteps) && inc.rateSteps.length > 0) {
    const matches = inc.rateSteps.filter((s) => {
      const start = s.startDate ? s.startDate.slice(0, 7) : null;
      const end = s.endDate ? s.endDate.slice(0, 7) : null;
      if (start && monthKey < start) return false;
      if (end && monthKey > end) return false;
      return true;
    });
    if (matches.length > 0) {
      matches.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
      if (matches[0].amount !== undefined && matches[0].amount !== '') {
        amt = parseEuro(matches[0].amount, amt);
      }
    }
  }
  return amt;
}

export default function IncomeManager({ api, currentMonth, onDataChanged }) {
  const [incomes, setIncomes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState('payrolls'); // 'payrolls' | 'punctual'

  // Modal Nómina (crear/editar)
  const [payrollModalOpen, setPayrollModalOpen] = useState(false);
  const [editingPayroll, setEditingPayroll] = useState(null);
  const [payrollForm, setPayrollForm] = useState({
    title: '',
    amount: '',
    dayOfMonth: 28,
    category: 'Sueldo',
    startDate: getLocalISODate().slice(0, 7),
    notes: ''
  });

  // Modal Paga Extra (crear/editar tocando cualquier mes)
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [extraParent, setExtraParent] = useState(null);
  const [editingExtra, setEditingExtra] = useState(null);
  const [extraForm, setExtraForm] = useState({
    title: 'Paga Extra Navidad',
    month: 12,
    dayOfMonth: 25,
    sameAsBase: false,
    amount: '',
    notes: ''
  });

  // Modal Tramo Salarial (subida/revisión)
  const [tramoModalOpen, setTramoModalOpen] = useState(false);
  const [tramoParent, setTramoParent] = useState(null);
  const [tramoForm, setTramoForm] = useState({
    startDate: getLocalISODate().slice(0, 7),
    endDate: '',
    amount: '',
    notes: 'Revisión salarial'
  });

  // Modal Ingreso Puntual
  const [punctualModalOpen, setPunctualModalOpen] = useState(false);
  const [editingPunctual, setEditingPunctual] = useState(null);
  const [punctualForm, setPunctualForm] = useState({
    title: '',
    category: 'Devolución IRPF / Hacienda',
    amount: '',
    date: getLocalISODate(),
    notes: ''
  });

  const activeYear = useMemo(() => {
    if (!currentMonth) return new Date().getFullYear();
    return parseInt(currentMonth.split('-')[0], 10) || new Date().getFullYear();
  }, [currentMonth]);

  const activeMonthNum = useMemo(() => {
    if (!currentMonth) return new Date().getMonth() + 1;
    return parseInt(currentMonth.split('-')[1], 10) || new Date().getMonth() + 1;
  }, [currentMonth]);

  useEffect(() => {
    loadIncomes();
  }, [currentMonth]);

  const loadIncomes = async () => {
    try {
      setLoading(true);
      const allTx = await api.getFinanceTransactions();
      setIncomes((allTx || []).filter((t) => t.type === 'ingreso'));
    } catch (err) {
      notify.error(err.message || 'Error cargando ingresos');
    } finally {
      setLoading(false);
    }
  };

  const recurringIncomes = useMemo(
    () => incomes.filter((i) => i.frequency !== 'puntual'),
    [incomes]
  );

  const punctualIncomes = useMemo(
    () =>
      incomes
        .filter((i) => i.frequency === 'puntual')
        .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '')),
    [incomes]
  );

  // Detectar pagas extra con título desajustado respecto al mes (p. ej. "Verano" en Febrero/Diciembre)
  const mismatchedExtras = useMemo(() => {
    const found = [];
    recurringIncomes.forEach((inc) => {
      (inc.extraPays || []).forEach((ex) => {
        if (isMismatchedExtraTitle(ex)) {
          found.push({ parent: inc, extra: ex, suggested: suggestExtraTitle(ex.month) });
        }
      });
    });
    return found;
  }, [recurringIncomes]);

  // Analítica global de nóminas y serie 12 meses para Recharts
  const payrollAnalytics = useMemo(() => {
    let annualBase = 0;
    let annualExtras = 0;
    let extraCount = 0;

    const monthlySeries = MONTHS.map((m) => {
      let baseSum = 0;
      let extraSum = 0;
      const details = [];

      recurringIncomes.forEach((inc) => {
        if (inc.active === false) return;
        const base = getEffectiveSalaryForMonth(inc, activeYear, m.num);
        baseSum += base;

        const extrasForMonth = (inc.extraPays || []).filter((e) => Number(e.month) === m.num);
        extrasForMonth.forEach((ex) => {
          const exAmt = ex.amount !== undefined && ex.amount !== '' && ex.amount !== null ? parseEuro(ex.amount, base) : base;
          extraSum += exAmt;
          details.push(`${ex.title} (${inc.title}): +${formatMoney(exAmt)}€`);
        });
      });

      baseSum = round2(baseSum);
      extraSum = round2(extraSum);
      annualBase = round2(annualBase + baseSum);
      annualExtras = round2(annualExtras + extraSum);

      return {
        month: m.num,
        short: m.short,
        full: m.full,
        base: baseSum,
        extra: extraSum,
        total: round2(baseSum + extraSum),
        details
      };
    });

    recurringIncomes.forEach((inc) => {
      if (inc.active === false) return;
      extraCount += (inc.extraPays || []).length;
    });

    const totalAnnual = round2(annualBase + annualExtras);
    const monthlyProrated = round2(totalAnnual / 12);
    const currentBaseMonth = monthlySeries[activeMonthNum - 1]?.base || 0;

    return {
      totalAnnual,
      annualBase,
      annualExtras,
      extraCount,
      monthlyProrated,
      currentBaseMonth,
      monthlySeries
    };
  }, [recurringIncomes, activeYear, activeMonthNum]);

  const punctualTotal = useMemo(
    () => round2(punctualIncomes.reduce((s, i) => s + parseEuro(i.amount, 0), 0)),
    [punctualIncomes]
  );

  // --- HANDLERS ---
  const handleFixMismatchedTitles = async () => {
    try {
      const grouped = new Map();
      mismatchedExtras.forEach(({ parent }) => grouped.set(parent.id, parent));

      for (const parent of grouped.values()) {
        const updatedExtras = (parent.extraPays || []).map((ex) =>
          isMismatchedExtraTitle(ex) ? { ...ex, title: suggestExtraTitle(ex.month) } : ex
        );
        await api.updateFinanceTransaction(parent.id, { extraPays: updatedExtras });
      }
      notify.success('Nombres de pagas extra actualizados según su mes');
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'No se pudieron actualizar los títulos');
    }
  };

  const openNewPayroll = () => {
    setEditingPayroll(null);
    setPayrollForm({
      title: '',
      amount: '',
      dayOfMonth: 28,
      category: 'Sueldo',
      startDate: currentMonth || getLocalISODate().slice(0, 7),
      notes: ''
    });
    setPayrollModalOpen(true);
  };

  const openEditPayroll = (inc) => {
    setEditingPayroll(inc);
    setPayrollForm({
      title: inc.title || '',
      amount: String(inc.amount || ''),
      dayOfMonth: inc.dayOfMonth || 28,
      category: inc.category || 'Sueldo',
      startDate: (inc.startDate || '').slice(0, 7) || currentMonth,
      notes: inc.notes || ''
    });
    setPayrollModalOpen(true);
  };

  const handleSavePayroll = async (e) => {
    e.preventDefault();
    const amt = parseEuro(payrollForm.amount, NaN);
    if (!payrollForm.title.trim() || Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce un nombre y un importe mensual válido');
      return;
    }

    try {
      const payload = {
        title: payrollForm.title.trim(),
        amount: amt,
        type: 'ingreso',
        category: payrollForm.category || 'Sueldo',
        frequency: 'mensual',
        dayOfMonth: Math.min(31, Math.max(1, parseInt(payrollForm.dayOfMonth, 10) || 28)),
        startDate: payrollForm.startDate || currentMonth,
        isIndefinite: true,
        notes: payrollForm.notes || '',
        extraPays: editingPayroll ? editingPayroll.extraPays || [] : [],
        rateSteps: editingPayroll ? editingPayroll.rateSteps || [] : []
      };

      if (editingPayroll) {
        await api.updateFinanceTransaction(editingPayroll.id, payload);
        notify.success('Nómina actualizada');
      } else {
        await api.addFinanceTransaction(payload);
        notify.success('Nómina creada');
      }
      setPayrollModalOpen(false);
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando nómina');
    }
  };

  const handleDeleteIncome = async (inc) => {
    const ok = await confirmDialog({
      title: 'Eliminar ingreso',
      message: `¿Eliminar «${inc.title}» y sus pagas extra asociadas?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteFinanceTransaction(inc.id);
      notify.info(`«${inc.title}» eliminado`);
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error al eliminar');
    }
  };

  // --- PAGAS EXTRA ---
  const openExtraModal = (parent, monthNum = 12, existingExtra = null) => {
    setExtraParent(parent);
    setEditingExtra(existingExtra);
    const baseAmt = parseEuro(parent.amount, 0);
    if (existingExtra) {
      const exAmt = parseEuro(existingExtra.amount, baseAmt);
      setExtraForm({
        title: existingExtra.title || suggestExtraTitle(existingExtra.month),
        month: Number(existingExtra.month) || monthNum,
        dayOfMonth: Number(existingExtra.dayOfMonth) || 25,
        sameAsBase: Math.abs(exAmt - baseAmt) < 0.01,
        amount: String(exAmt),
        notes: existingExtra.notes || ''
      });
    } else {
      setExtraForm({
        title: suggestExtraTitle(monthNum),
        month: monthNum,
        dayOfMonth: Number(parent.dayOfMonth) || 25,
        sameAsBase: true,
        amount: String(baseAmt),
        notes: ''
      });
    }
    setExtraModalOpen(true);
  };

  const handleSelectExtraMonth = (mNum) => {
    setExtraForm((prev) => {
      const prevWasAuto = MONTHS.some((m) => m.suggestedExtra === prev.title) || !prev.title.trim();
      return {
        ...prev,
        month: mNum,
        title: prevWasAuto ? suggestExtraTitle(mNum) : prev.title
      };
    });
  };

  const handleSaveExtra = async (e) => {
    e.preventDefault();
    if (!extraParent) return;
    const baseAmt = parseEuro(extraParent.amount, 0);
    const finalAmt = extraForm.sameAsBase ? baseAmt : parseEuro(extraForm.amount, NaN);
    if (Number.isNaN(finalAmt) || finalAmt <= 0) {
      notify.warning('Introduce un importe válido para la paga extra');
      return;
    }

    const currentExtras = Array.isArray(extraParent.extraPays) ? [...extraParent.extraPays] : [];
    const entry = {
      id: editingExtra?.id || `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: extraForm.title.trim() || suggestExtraTitle(extraForm.month),
      month: Number(extraForm.month),
      dayOfMonth: Math.min(31, Math.max(1, parseInt(extraForm.dayOfMonth, 10) || 25)),
      amount: finalAmt,
      notes: extraForm.notes || 'Paga extra'
    };

    const nextExtras = editingExtra
      ? currentExtras.map((x) => (x.id === editingExtra.id ? entry : x))
      : [...currentExtras, entry];
    nextExtras.sort((a, b) => Number(a.month) - Number(b.month));

    try {
      await api.updateFinanceTransaction(extraParent.id, { extraPays: nextExtras });
      notify.success(editingExtra ? 'Paga extra actualizada' : 'Paga extra añadida');
      setExtraModalOpen(false);
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando paga extra');
    }
  };

  const handleDeleteExtra = async (parent, extra) => {
    const ok = await confirmDialog({
      title: 'Eliminar paga extra',
      message: `¿Quitar «${extra.title}» (${MONTHS[extra.month - 1]?.full}) de la nómina de ${parent.title}?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    const nextExtras = (parent.extraPays || []).filter((x) => x.id !== extra.id);
    try {
      await api.updateFinanceTransaction(parent.id, { extraPays: nextExtras });
      setExtraModalOpen(false);
      notify.info('Paga extra eliminada');
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar');
    }
  };

  // --- TRAMOS SALARIALES ---
  const openTramoModal = (parent) => {
    setTramoParent(parent);
    setTramoForm({
      startDate: currentMonth || getLocalISODate().slice(0, 7),
      endDate: '',
      amount: String(parent.amount || ''),
      notes: 'Subida salarial'
    });
    setTramoModalOpen(true);
  };

  const handleSaveTramo = async (e) => {
    e.preventDefault();
    if (!tramoParent) return;
    const amt = parseEuro(tramoForm.amount, NaN);
    if (Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce un importe válido para el tramo');
      return;
    }
    const nextSteps = [
      ...(tramoParent.rateSteps || []),
      {
        id: `step-${Date.now()}`,
        startDate: tramoForm.startDate,
        endDate: tramoForm.endDate || null,
        amount: amt,
        frequency: 'mensual',
        notes: tramoForm.notes || 'Revisión salarial'
      }
    ];
    try {
      await api.updateFinanceTransaction(tramoParent.id, { rateSteps: nextSteps });
      setTramoModalOpen(false);
      notify.success('Tramo salarial guardado');
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando tramo');
    }
  };

  const handleDeleteTramo = async (parent, stepId) => {
    const nextSteps = (parent.rateSteps || []).filter((s) => s.id !== stepId);
    try {
      await api.updateFinanceTransaction(parent.id, { rateSteps: nextSteps });
      notify.info('Tramo eliminado');
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error eliminando tramo');
    }
  };

  // --- INGRESOS PUNTUALES ---
  const openPunctualModal = (item = null) => {
    setEditingPunctual(item);
    if (item) {
      setPunctualForm({
        title: item.title || '',
        category: item.category || 'Otros Ingresos',
        amount: String(item.amount || ''),
        date: item.startDate?.length >= 10 ? item.startDate.slice(0, 10) : `${(item.startDate || currentMonth).slice(0, 7)}-${String(item.dayOfMonth || 1).padStart(2, '0')}`,
        notes: item.notes || ''
      });
    } else {
      setPunctualForm({
        title: '',
        category: 'Devolución IRPF / Hacienda',
        amount: '',
        date: getLocalISODate(),
        notes: ''
      });
    }
    setPunctualModalOpen(true);
  };

  const handleSavePunctual = async (e) => {
    e.preventDefault();
    const amt = parseEuro(punctualForm.amount, NaN);
    if (!punctualForm.title.trim() || Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce concepto e importe válido');
      return;
    }
    const parts = (punctualForm.date || getLocalISODate()).split('-');
    const payload = {
      title: punctualForm.title.trim(),
      amount: amt,
      type: 'ingreso',
      category: punctualForm.category || 'Otros Ingresos',
      frequency: 'puntual',
      startDate: punctualForm.date,
      dayOfMonth: parseInt(parts[2], 10) || 1,
      monthOfYear: parseInt(parts[1], 10) || 1,
      notes: punctualForm.notes || '',
      initialPaid: true
    };
    try {
      if (editingPunctual) {
        await api.updateFinanceTransaction(editingPunctual.id, payload);
        notify.success('Ingreso puntual actualizado');
      } else {
        await api.addFinanceTransaction(payload);
        notify.success('Ingreso puntual registrado');
      }
      setPunctualModalOpen(false);
      await loadIncomes();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando ingreso');
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. CABECERA Y KPIs DE INGRESOS */}
      <div className="atelier-plate rounded-[24px] overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px bg-line">
        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
            Total Anual ({activeYear})
          </span>
          <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-moss tabular whitespace-nowrap mt-1">
            {formatMoney(payrollAnalytics.totalAnnual)}€
          </p>
          <span className="text-[11px] text-ink-muted">Base + pagas extra</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
            Media Real Prorrateada
          </span>
          <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-ink tabular whitespace-nowrap mt-1">
            {formatMoney(payrollAnalytics.monthlyProrated)}€
          </p>
          <span className="text-[11px] text-ink-muted">Equivalente mensual (÷12)</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
            Base Mensual Fija
          </span>
          <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-ink tabular whitespace-nowrap mt-1">
            {formatMoney(payrollAnalytics.currentBaseMonth)}€
          </p>
          <span className="text-[11px] text-ink-muted">{recurringIncomes.length} nóminas activas</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ochre font-bold block">
            Pagas Extra / Año
          </span>
          <p className="font-mono text-[clamp(1rem,4.2vw,1.5rem)] font-bold text-ochre tabular whitespace-nowrap mt-1">
            +{formatMoney(payrollAnalytics.annualExtras)}€
          </p>
          <span className="text-[11px] text-ink-muted">{payrollAnalytics.extraCount} pagas programadas</span>
        </div>
      </div>

      {/* 2. AVISO INTELIGENTE SI HAY PAGAS EXTRA CON NOMBRE AMBIGUO EN BD */}
      {mismatchedExtras.length > 0 && (
        <div className="p-4 rounded-2xl bg-ochre-soft border border-ochre/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Wand2 className="w-5 h-5 text-ochre flex-shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-ink">
              <p className="font-bold">
                Detectadas {mismatchedExtras.length} pagas extra con el título «Paga Extra Verano» fuera de verano
              </p>
              <p className="text-ink-secondary text-xs mt-0.5">
                {mismatchedExtras.map((m) => `${m.parent.title} (${MONTHS[m.extra.month - 1]?.short} → ${m.suggested})`).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleFixMismatchedTitles}
            className="min-h-[44px] px-4 rounded-xl bg-ink text-plate font-semibold text-xs flex items-center justify-center gap-1.5 flex-shrink-0 touch-press"
          >
            <Check className="w-4 h-4" />
            <span>Corregir nombres ahora</span>
          </button>
        </div>
      )}

      {/* 3. GRÁFICO INTERACTIVO DE NÓMINAS BASE + PAGAS EXTRA (12 MESES) */}
      <section className="atelier-plate rounded-[24px] p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Distribución Salarial {activeYear}
            </span>
            <h3 className="font-editorial text-2xl text-ink leading-tight">
              Base mensual y picos de pagas extra
            </h3>
          </div>
          <div className="flex items-center gap-4 text-xs text-ink-secondary">
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-sm bg-moss inline-block" />
              Nómina base
            </span>
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-sm bg-ochre inline-block" />
              Pagas extra
            </span>
          </div>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={payrollAnalytics.monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
              <XAxis dataKey="short" stroke="var(--ink-muted)" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis
                stroke="var(--ink-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${Math.round(v / 1000 * 10) / 10}k`}
              />
              <Tooltip
                cursor={{ fill: 'var(--bg-recessed)', opacity: 0.6 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload;
                  return (
                    <div className="atelier-elevated p-3.5 rounded-xl text-xs space-y-1.5 min-w-[190px]">
                      <p className="font-bold text-ink text-sm">{row.full} {activeYear}</p>
                      <div className="flex justify-between font-mono text-moss">
                        <span>Base:</span>
                        <strong>+{formatMoney(row.base)}€</strong>
                      </div>
                      {row.extra > 0 && (
                        <div className="flex justify-between font-mono text-ochre">
                          <span>Pagas Extra:</span>
                          <strong>+{formatMoney(row.extra)}€</strong>
                        </div>
                      )}
                      <div className="flex justify-between font-mono text-ink font-bold pt-1 border-t border-line">
                        <span>Total Mes:</span>
                        <span>+{formatMoney(row.total)}€</span>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="base" stackId="a" fill="var(--accent-moss)" radius={[0, 0, 4, 4]} maxBarSize={34} />
              <Bar dataKey="extra" stackId="a" fill="var(--accent-ochre)" radius={[6, 6, 0, 0]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 4. BARRA DE SECCIÓN + ACCIÓN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSection('payrolls')}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors touch-press ${
              section === 'payrolls' ? 'bg-plate text-ink border border-line-strong shadow-plate' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-moss" />
            <span>Nóminas & Extras ({recurringIncomes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('punctual')}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors touch-press ${
              section === 'punctual' ? 'bg-plate text-ink border border-line-strong shadow-plate' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Gift className="w-4 h-4 text-cobalt" />
            <span>Puntuales ({punctualIncomes.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => (section === 'payrolls' ? openNewPayroll() : openPunctualModal(null))}
          className="min-h-[46px] px-5 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press"
        >
          <Plus className="w-4 h-4" />
          <span>{section === 'payrolls' ? 'Nueva Nómina' : 'Nuevo Ingreso Puntual'}</span>
        </button>
      </div>

      {/* 5. SECCIÓN NÓMINAS CON TIRA INTERACTIVA DE 12 MESES */}
      {section === 'payrolls' ? (
        loading && recurringIncomes.length === 0 ? (
          <div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />
        ) : (
          <div className="space-y-4">
            {recurringIncomes.map((inc) => {
              const extras = Array.isArray(inc.extraPays) ? inc.extraPays : [];
              const tramos = Array.isArray(inc.rateSteps) ? inc.rateSteps : [];
              const baseAmt = getEffectiveSalaryForMonth(inc, activeYear, activeMonthNum);
              const extrasSum = round2(
                extras.reduce((s, e) => s + (e.amount !== undefined && e.amount !== '' ? parseEuro(e.amount, baseAmt) : baseAmt), 0)
              );
              const annualTotal = round2(baseAmt * 12 + extrasSum);
              const numPays = 12 + extras.length;

              return (
                <article key={inc.id} className="atelier-plate rounded-[24px] p-5 sm:p-6 space-y-5">
                  {/* Cabecera titular + resumen anual */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-line">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h4 className="font-editorial text-3xl text-ink leading-none">{inc.title}</h4>
                        <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-moss-soft text-moss">
                          {numPays} pagas/año
                        </span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg bg-recessed text-ink-secondary border border-line">
                          Día {inc.dayOfMonth || 28}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted font-mono tabular">
                        Base: <strong className="text-ink">{formatMoney(baseAmt)}€/mes</strong> · Total anual:{' '}
                        <strong className="text-moss">{formatMoney(annualTotal)}€</strong> · Prorrateo:{' '}
                        <strong className="text-ink">{formatMoney(annualTotal / 12)}€/mes</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openExtraModal(inc, 12, null)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-ochre-soft text-ochre border border-ochre/30 hover:border-ochre text-xs font-bold flex items-center gap-1.5 touch-press"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>+ Paga Extra</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openTramoModal(inc)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>+ Subida</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPayroll(inc)}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                        aria-label={`Editar nómina ${inc.title}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteIncome(inc)}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-signal-soft text-ink-muted hover:text-signal border border-line flex items-center justify-center touch-press"
                        aria-label={`Eliminar nómina ${inc.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* TIRA INTERACTIVA DE 12 MESES — TOCAR CUALQUIER MES GESTIONA SU PAGA EXTRA */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-ink-muted">
                      <span className="font-mono uppercase tracking-[0.12em]">
                        Calendario de pagas ({activeYear}) — toca cualquier mes para añadir o editar paga extra
                      </span>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2">
                      {MONTHS.map((m) => {
                        const monthBase = getEffectiveSalaryForMonth(inc, activeYear, m.num);
                        const monthExtra = extras.find((e) => Number(e.month) === m.num) || null;
                        const extraAmt = monthExtra
                          ? monthExtra.amount !== undefined && monthExtra.amount !== ''
                            ? parseEuro(monthExtra.amount, monthBase)
                            : monthBase
                          : 0;
                        const isNow = m.num === activeMonthNum;

                        return (
                          <button
                            key={m.num}
                            type="button"
                            onClick={() => openExtraModal(inc, m.num, monthExtra)}
                            className={`min-h-[76px] p-2 rounded-xl border text-left flex flex-col justify-between transition-all touch-press ${
                              monthExtra
                                ? 'bg-ochre-soft border-ochre text-ink shadow-plate'
                                : isNow
                                ? 'bg-elevated border-ink text-ink'
                                : 'bg-recessed/55 border-line hover:border-line-strong text-ink-secondary hover:text-ink'
                            }`}
                            title={
                              monthExtra
                                ? `${monthExtra.title}: +${formatMoney(extraAmt)}€ (día ${monthExtra.dayOfMonth}) · Tocar para editar`
                                : `Tocar para añadir paga extra en ${m.full}`
                            }
                          >
                            <div className="flex items-center justify-between w-full">
                              <span className={`font-mono text-[10.5px] font-bold uppercase ${isNow ? 'text-signal' : ''}`}>
                                {m.short}
                              </span>
                              {monthExtra && (
                                <Sparkles className="w-3 h-3 text-ochre flex-shrink-0" />
                              )}
                            </div>

                            <div>
                              <span className="font-mono text-xs font-bold tabular block leading-tight text-ink">
                                {formatCompactMoney(monthBase + extraAmt)}€
                              </span>
                              <span className={`font-mono text-[9.5px] block truncate ${monthExtra ? 'text-ochre font-bold' : 'text-ink-muted'}`}>
                                {monthExtra ? `+${formatCompactMoney(extraAmt)}€` : 'Base'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Resumen explícito de Pagas Extra + Tramos si existen */}
                  {(extras.length > 0 || tramos.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      {extras.length > 0 && (
                        <div className="p-3.5 rounded-2xl bg-recessed/55 border border-line space-y-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ochre font-bold block">
                            Pagas Extra Configuradas ({extras.length})
                          </span>
                          <div className="space-y-1.5">
                            {extras.map((ex) => (
                              <button
                                key={ex.id}
                                type="button"
                                onClick={() => openExtraModal(inc, Number(ex.month), ex)}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-plate hover:bg-elevated border border-line flex items-center justify-between gap-2 text-left touch-press"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-ink truncate">{ex.title}</p>
                                  <p className="font-mono text-[10.5px] text-ink-muted">
                                    {MONTHS[Number(ex.month) - 1]?.full} · día {ex.dayOfMonth || 25}
                                  </p>
                                </div>
                                <span className="font-mono text-xs font-bold text-ochre tabular flex-shrink-0">
                                  +{formatMoney(ex.amount ?? baseAmt)}€
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {tramos.length > 0 && (
                        <div className="p-3.5 rounded-2xl bg-recessed/55 border border-line space-y-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-cobalt font-bold block">
                            Historial de Subidas / Tramos ({tramos.length})
                          </span>
                          <div className="space-y-1.5">
                            {tramos.map((st) => (
                              <div
                                key={st.id}
                                className="min-h-[44px] px-3 py-2 rounded-xl bg-plate border border-line flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-ink truncate">{st.notes || 'Tramo salarial'}</p>
                                  <p className="font-mono text-[10.5px] text-ink-muted">
                                    Desde {st.startDate} {st.endDate ? `hasta ${st.endDate}` : '(vigente)'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="font-mono text-xs font-bold text-moss tabular">
                                    {formatMoney(st.amount)}€/mes
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTramo(inc, st.id)}
                                    className="min-w-[34px] min-h-[34px] rounded-lg text-ink-muted hover:text-signal flex items-center justify-center"
                                    aria-label="Eliminar tramo"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : (
        /* SECCIÓN INGRESOS PUNTUALES */
        <div className="atelier-plate rounded-[24px] overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Ingresos Extraordinarios ({punctualIncomes.length})
            </span>
            <span className="font-mono text-sm font-bold text-moss tabular">
              +{formatMoney(punctualTotal)}€ acumulados
            </span>
          </div>

          {punctualIncomes.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Gift className="w-8 h-8 text-ink-muted mx-auto" />
              <p className="text-sm font-bold text-ink">Sin ingresos puntuales registrados</p>
              <p className="text-xs text-ink-muted">Añade devoluciones de Hacienda, intereses, ventas o regalos.</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {punctualIncomes.map((item) => (
                <div
                  key={item.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-recessed/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink truncate">{item.title}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {item.startDate || '—'} · {item.category || 'Puntual'}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="font-mono text-sm sm:text-base font-bold text-moss tabular">
                      +{formatMoney(item.amount)}€
                    </span>
                    <button
                      type="button"
                      onClick={() => openPunctualModal(item)}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                      aria-label={`Editar ${item.title}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteIncome(item)}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-recessed border border-line text-ink-muted hover:text-signal flex items-center justify-center touch-press"
                      aria-label={`Eliminar ${item.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: CREAR / EDITAR NÓMINA */}
      <Modal
        isOpen={payrollModalOpen}
        onClose={() => setPayrollModalOpen(false)}
        title={editingPayroll ? `Editar Nómina · ${editingPayroll.title}` : 'Nueva Nómina Mensual'}
        subtitle="Después podrás tocar cualquier mes de su tira anual para añadir pagas extra"
      >
        <form onSubmit={handleSavePayroll} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Titular / Nombre *</label>
              <input
                type="text"
                required
                placeholder="Ej: Nómina Sergio, Nómina Irene..."
                value={payrollForm.title}
                onChange={(e) => setPayrollForm({ ...payrollForm, title: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe Neto Mensual (€) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="2200,00"
                value={payrollForm.amount}
                onChange={(e) => setPayrollForm({ ...payrollForm, amount: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Día de cobro</label>
              <input
                type="number"
                min="1"
                max="31"
                value={payrollForm.dayOfMonth}
                onChange={(e) => setPayrollForm({ ...payrollForm, dayOfMonth: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Desde mes</label>
              <input
                type="month"
                value={payrollForm.startDate}
                onChange={(e) => setPayrollForm({ ...payrollForm, startDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Notas</label>
            <input
              type="text"
              value={payrollForm.notes}
              onChange={(e) => setPayrollForm({ ...payrollForm, notes: e.target.value })}
              placeholder="Empresa, cuenta domiciliada..."
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button type="button" onClick={() => setPayrollModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Guardar Nómina
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: GESTIONAR PAGA EXTRA (CON SELECTOR TÁCTIL 12 MESES) */}
      <Modal
        isOpen={extraModalOpen}
        onClose={() => setExtraModalOpen(false)}
        title={editingExtra ? `Paga Extra · ${extraParent?.title}` : `Añadir Paga Extra · ${extraParent?.title}`}
        subtitle="Elige el mes de cobro, el importe y el día exacto"
      >
        <form onSubmit={handleSaveExtra} className="space-y-4">
          <div className="space-y-1.5">
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
              Mes de cobro
            </label>
            <div className="grid grid-cols-4 gap-2">
              {MONTHS.map((m) => {
                const active = Number(extraForm.month) === m.num;
                return (
                  <button
                    key={m.num}
                    type="button"
                    onClick={() => handleSelectExtraMonth(m.num)}
                    className={`min-h-[44px] rounded-xl font-mono text-xs font-bold border transition-colors touch-press ${
                      active
                        ? 'bg-ochre text-[#FAF8F3] border-ochre'
                        : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    {m.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Nombre de la paga extra</label>
            <input
              type="text"
              required
              value={extraForm.title}
              onChange={(e) => setExtraForm({ ...extraForm, title: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-recessed border border-line space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[36px]">
              <span className="text-xs font-semibold text-ink">
                Mismo importe que la nómina base ({formatMoney(extraParent?.amount || 0)}€)
              </span>
              <input
                type="checkbox"
                checked={extraForm.sameAsBase}
                onChange={(e) =>
                  setExtraForm({
                    ...extraForm,
                    sameAsBase: e.target.checked,
                    amount: e.target.checked ? String(extraParent?.amount || '') : extraForm.amount
                  })
                }
                className="w-5 h-5 accent-[var(--accent-ochre)]"
              />
            </label>

            {!extraForm.sameAsBase && (
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe personalizado (€)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={extraForm.amount}
                  onChange={(e) => setExtraForm({ ...extraForm, amount: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-base font-mono font-bold"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-secondary">Día de cobro</label>
            <div className="flex items-center gap-2 flex-wrap">
              {[15, 16, 20, 25, 28].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setExtraForm({ ...extraForm, dayOfMonth: d })}
                  className={`min-h-[40px] px-3 rounded-xl font-mono text-xs font-bold border touch-press ${
                    Number(extraForm.dayOfMonth) === d
                      ? 'bg-ink text-plate border-ink'
                      : 'bg-recessed text-ink-secondary border-line'
                  }`}
                >
                  Día {d}
                </button>
              ))}
              <input
                type="number"
                min="1"
                max="31"
                value={extraForm.dayOfMonth}
                onChange={(e) => setExtraForm({ ...extraForm, dayOfMonth: e.target.value })}
                className="w-20 min-h-[40px] px-3 rounded-xl atelier-input text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            {editingExtra ? (
              <button
                type="button"
                onClick={() => handleDeleteExtra(extraParent, editingExtra)}
                className="min-h-touch px-4 rounded-xl bg-signal-soft text-signal border border-signal/30 font-semibold text-xs flex items-center gap-1.5 touch-press"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setExtraModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
                Cancelar
              </button>
              <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
                Guardar
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: SUBIDA / TRAMO SALARIAL */}
      <Modal
        isOpen={tramoModalOpen}
        onClose={() => setTramoModalOpen(false)}
        title={`Nuevo Tramo · ${tramoParent?.title || ''}`}
        subtitle="Programa una subida o cambio de importe a partir de un mes concreto"
      >
        <form onSubmit={handleSaveTramo} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Desde mes *</label>
              <input
                type="month"
                required
                value={tramoForm.startDate}
                onChange={(e) => setTramoForm({ ...tramoForm, startDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Hasta mes (opcional)</label>
              <input
                type="month"
                value={tramoForm.endDate}
                onChange={(e) => setTramoForm({ ...tramoForm, endDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Nuevo importe mensual (€) *</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={tramoForm.amount}
              onChange={(e) => setTramoForm({ ...tramoForm, amount: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-base font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Motivo</label>
            <input
              type="text"
              value={tramoForm.notes}
              onChange={(e) => setTramoForm({ ...tramoForm, notes: e.target.value })}
              placeholder="Ej: Revisión anual IPC"
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setTramoModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Guardar Tramo
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 4: INGRESO PUNTUAL */}
      <Modal
        isOpen={punctualModalOpen}
        onClose={() => setPunctualModalOpen(false)}
        title={editingPunctual ? 'Editar Ingreso Puntual' : 'Nuevo Ingreso Puntual'}
        subtitle="Devoluciones, intereses, ventas o ingresos extraordinarios"
      >
        <form onSubmit={handleSavePunctual} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Concepto *</label>
              <input
                type="text"
                required
                placeholder="Ej: Intereses Bankinter, Devolución IRPF"
                value={punctualForm.title}
                onChange={(e) => setPunctualForm({ ...punctualForm, title: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe (€) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="150,00"
                value={punctualForm.amount}
                onChange={(e) => setPunctualForm({ ...punctualForm, amount: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
              <select
                value={punctualForm.category}
                onChange={(e) => setPunctualForm({ ...punctualForm, category: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              >
                {PUNCTUAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Fecha</label>
              <input
                type="date"
                value={punctualForm.date}
                onChange={(e) => setPunctualForm({ ...punctualForm, date: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Notas</label>
            <input
              type="text"
              value={punctualForm.notes}
              onChange={(e) => setPunctualForm({ ...punctualForm, notes: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setPunctualModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Guardar Ingreso
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
