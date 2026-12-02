import React, { useState, useEffect, useMemo } from 'react';
import {
  Layers,
  Repeat,
  Zap,
  Plus,
  Edit3,
  Trash2,
  Check,
  Search,
  Smartphone,
  Copy,
  X,
  Send,
  Pause,
  Play,
  CalendarRange
} from 'lucide-react';
import Modal from '../Modal';
import { notify, confirmDialog } from '../feedback/feedback';
import { formatMoney, parseEuro, getLocalISODate, round2 } from '../../utils/format';

const MONTHS = [
  { num: 1, short: 'Ene', full: 'Enero' },
  { num: 2, short: 'Feb', full: 'Febrero' },
  { num: 3, short: 'Mar', full: 'Marzo' },
  { num: 4, short: 'Abr', full: 'Abril' },
  { num: 5, short: 'May', full: 'Mayo' },
  { num: 6, short: 'Jun', full: 'Junio' },
  { num: 7, short: 'Jul', full: 'Julio' },
  { num: 8, short: 'Ago', full: 'Agosto' },
  { num: 9, short: 'Sep', full: 'Septiembre' },
  { num: 10, short: 'Oct', full: 'Octubre' },
  { num: 11, short: 'Nov', full: 'Noviembre' },
  { num: 12, short: 'Dic', full: 'Diciembre' }
];

const QUICK_CHIPS = [
  { title: 'Café', category: 'Restaurantes & Bares', amount: '2.90' },
  { title: 'Supermercado', category: 'Alimentación', amount: '' },
  { title: 'Gasolina', category: 'Combustible', amount: '50.00' },
  { title: 'Farmacia', category: 'Salud & Farmacia', amount: '' },
  { title: 'Restaurante', category: 'Restaurantes & Bares', amount: '' },
  { title: 'Transporte', category: 'Transporte Público', amount: '' }
];

const DEFAULT_CATEGORIES = [
  'Alimentación',
  'Restaurantes & Bares',
  'Vivienda',
  'Suministros',
  'Seguros',
  'Vehículo',
  'Combustible',
  'Comunicaciones',
  'Salud & Farmacia',
  'Ocio',
  'Impuestos',
  'Transporte Público',
  'Gastos Puntuales',
  'General'
];

function monthlyEquivalent(exp) {
  if (exp.active === false) return 0;
  const amt = parseEuro(exp.amount, 0);
  if (exp.frequency === 'anual') return amt / 12;
  if (exp.frequency === 'semestral') return amt / 6;
  if (exp.frequency === 'trimestral') return amt / 3;
  if (Array.isArray(exp.activeMonths) && exp.activeMonths.length > 0 && exp.activeMonths.length < 12) {
    return (amt * exp.activeMonths.length) / 12;
  }
  return amt;
}

function describeFrequency(exp) {
  const mName = MONTHS[Number(exp.monthOfYear) - 1]?.full;
  if (exp.frequency === 'anual') return `Anual${mName ? ` · ${mName}` : ''} (día ${exp.dayOfMonth || 1})`;
  if (exp.frequency === 'semestral') return `Semestral · día ${exp.dayOfMonth || 1}`;
  if (exp.frequency === 'trimestral') return `Trimestral · día ${exp.dayOfMonth || 1}`;
  if (Array.isArray(exp.activeMonths) && exp.activeMonths.length > 0 && exp.activeMonths.length < 12) {
    return `Mensual (${exp.activeMonths.length} meses) · día ${exp.dayOfMonth || 1}`;
  }
  return `Mensual · día ${exp.dayOfMonth || 1}`;
}

export default function ExpensesManager({
  api,
  currentMonth,
  accounts = [],
  onDataChanged,
  initialSubTab = 'all',
  subTabNonce = 0
}) {
  const [activeTab, setActiveTab] = useState(initialSubTab); // 'all' | 'recurring' | 'punctual' | 'shortcuts'
  const [recurringExpenses, setRecurringExpenses] = useState([]);
  const [punctualExpenses, setPunctualExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [bankAccounts, setBankAccounts] = useState(accounts);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');

  // Apunte rápido en 1 línea
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickCategory, setQuickCategory] = useState('Alimentación');
  const [quickAccountId, setQuickAccountId] = useState('acc-santander-prepago');
  const [quickCardId, setQuickCardId] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  // Modal unificado crear/editar gasto
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit'
  const [expenseKind, setExpenseKind] = useState('recurring'); // 'recurring' | 'punctual'
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState({
    title: '',
    amount: '',
    category: 'Vivienda',
    frequency: 'mensual',
    dayOfMonth: 1,
    monthOfYear: 1,
    startDate: getLocalISODate().slice(0, 7),
    date: getLocalISODate(),
    accountId: 'acc-sabadell',
    cardId: '',
    paymentMethod: 'Apple Pay',
    notes: '',
    activeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    customMonthsEnabled: false
  });

  // Atajos iOS
  const [copiedKey, setCopiedKey] = useState(null);
  const [testSending, setTestSending] = useState(false);
  const [testPayload, setTestPayload] = useState({
    titulo: 'Café prueba',
    importe: '2.90',
    categoria: 'Restaurantes & Bares',
    metodo_pago: 'Apple Pay'
  });

  const webhookUrl = api.getShortcutsWebhookUrl
    ? api.getShortcutsWebhookUrl()
    : `${window.location.origin}/api/finance/shortcuts/gasto`;

  useEffect(() => {
    if (initialSubTab) setActiveTab(initialSubTab);
  }, [initialSubTab, subTabNonce]);

  useEffect(() => {
    if (Array.isArray(accounts) && accounts.length > 0) setBankAccounts(accounts);
  }, [accounts]);

  useEffect(() => {
    loadAllExpenses();
  }, [currentMonth]);

  const loadAllExpenses = async () => {
    try {
      setLoading(true);
      const [allTx, punctualRes, allCats, allAccs] = await Promise.all([
        api.getFinanceTransactions ? api.getFinanceTransactions() : [],
        api.getPunctualExpenses ? api.getPunctualExpenses(300) : [],
        api.getFinanceCategories ? api.getFinanceCategories() : [],
        api.getBankAccounts ? api.getBankAccounts() : accounts
      ]);
      if (Array.isArray(allAccs) && allAccs.length > 0) {
        setBankAccounts(allAccs);
      }

      const isLoan = (t) => {
        if (t.loanId) return true;
        const c = (t.category || '').toLowerCase();
        const title = (t.title || '').toLowerCase();
        return c === 'préstamos' || c === 'prestamos' || title.includes('hipoteca') || title.includes('préstamo') || title.includes('prestamo');
      };

      const recurring = (allTx || []).filter((t) => t.type === 'gasto' && t.frequency !== 'puntual' && !isLoan(t));
      setRecurringExpenses(recurring);

      const pgList = Array.isArray(punctualRes) ? punctualRes : punctualRes?.data || [];
      const txPunctual = (allTx || [])
        .filter((t) => t.type === 'gasto' && t.frequency === 'puntual')
        .map((t) => ({
          id: t.id,
          titulo: t.title,
          importe: t.amount,
          categoria: t.category || 'Gastos Puntuales',
          fecha: t.startDate || (t.createdAt ? t.createdAt.slice(0, 10) : ''),
          metodo_pago: t.paymentMethod || 'Manual',
          accountId: t.accountId || 'acc-sabadell',
          cardId: t.cardId || null,
          cardName: t.cardName || t.bank || null,
          notas: t.notes || '',
          origen: t.source || 'app_manual'
        }));

      const seen = new Set();
      const unified = [];
      [...pgList, ...txPunctual].forEach((item) => {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          unified.push(item);
        }
      });
      unified.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
      setPunctualExpenses(unified);
      setCategories(allCats || []);
    } catch (err) {
      notify.error(err.message || 'Error cargando gastos');
    } finally {
      setLoading(false);
    }
  };

  const allCategoriesList = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    categories.forEach((c) => c?.name && set.add(c.name));
    recurringExpenses.forEach((r) => r.category && set.add(r.category));
    punctualExpenses.forEach((p) => p.categoria && set.add(p.categoria));
    return Array.from(set);
  }, [categories, recurringExpenses, punctualExpenses]);

  const accountById = useMemo(() => new Map(bankAccounts.map((a) => [a.id, a])), [bankAccounts]);

  const metrics = useMemo(() => {
    const recScoped = accountFilter === 'all'
      ? recurringExpenses
      : recurringExpenses.filter((e) => (e.accountId || 'acc-sabadell') === accountFilter);
    const punScoped = accountFilter === 'all'
      ? punctualExpenses
      : punctualExpenses.filter((p) => (p.accountId || p.account_id || 'acc-upone') === accountFilter);

    const recurringMonthlyAvg = round2(recScoped.reduce((s, r) => s + monthlyEquivalent(r), 0));
    const punctualThisMonth = round2(
      punScoped
        .filter((p) => (p.fecha || '').startsWith(currentMonth || ''))
        .reduce((s, p) => s + parseEuro(p.importe, 0), 0)
    );
    const punctualThisMonthCount = punScoped.filter((p) => (p.fecha || '').startsWith(currentMonth || '')).length;
    const totalPunctualAll = round2(punScoped.reduce((s, p) => s + parseEuro(p.importe, 0), 0));

    // Top categorías de tickets puntuales (para el gráfico de barras)
    const catMap = {};
    punScoped.forEach((p) => {
      const k = p.categoria || 'Gastos Puntuales';
      catMap[k] = round2((catMap[k] || 0) + parseEuro(p.importe, 0));
    });
    const topCategories = Object.entries(catMap)
      .map(([name, amount]) => ({ name, amount, pct: totalPunctualAll > 0 ? Math.round((amount / totalPunctualAll) * 100) : 0 }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    return {
      recurringMonthlyAvg,
      punctualThisMonth,
      punctualThisMonthCount,
      totalEstimated: round2(recurringMonthlyAvg + punctualThisMonth),
      topCategories
    };
  }, [recurringExpenses, punctualExpenses, currentMonth, accountFilter]);

  const q = searchQuery.trim().toLowerCase();

  const filteredRecurring = useMemo(() => {
    return recurringExpenses.filter((e) => {
      if (accountFilter !== 'all' && (e.accountId || 'acc-sabadell') !== accountFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        (e.title || '').toLowerCase().includes(q) ||
        (e.category || '').toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q)
      );
    });
  }, [recurringExpenses, accountFilter, categoryFilter, q]);

  const filteredPunctual = useMemo(() => {
    return punctualExpenses.filter((p) => {
      const pAcc = p.accountId || p.account_id || 'acc-upone';
      if (accountFilter !== 'all' && pAcc !== accountFilter) return false;
      if (categoryFilter !== 'all' && (p.categoria || 'Gastos Puntuales') !== categoryFilter) return false;
      if (!q) return true;
      return (
        (p.titulo || '').toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q) ||
        (p.cardName || p.card_name || '').toLowerCase().includes(q) ||
        (p.notas || '').toLowerCase().includes(q)
      );
    });
  }, [punctualExpenses, accountFilter, categoryFilter, q]);

  const unifiedAll = useMemo(() => {
    const rec = filteredRecurring.map((r) => {
      const acc = accountById.get(r.accountId || 'acc-sabadell');
      return {
        id: r.id,
        kind: 'recurring',
        raw: r,
        title: r.title,
        amount: parseEuro(r.amount, 0),
        category: r.category || 'General',
        accountName: acc?.name || r.bank || 'Banco Sabadell',
        accountColor: acc?.color || '#0084C9',
        cardLabel: r.cardName || '',
        meta: describeFrequency(r),
        active: r.active !== false
      };
    });
    const pun = filteredPunctual.map((p) => {
      const accId = p.accountId || p.account_id || 'acc-upone';
      const acc = accountById.get(accId);
      const cardLabel = p.cardName || p.card_name || '';
      return {
        id: p.id,
        kind: 'punctual',
        raw: p,
        title: p.titulo,
        amount: parseEuro(p.importe, 0),
        category: p.categoria || 'Gastos Puntuales',
        accountName: acc?.name || p.bankName || 'UpOne',
        accountColor: acc?.color || '#1B6B4B',
        cardLabel,
        meta: `${p.fecha || '—'}${cardLabel ? ` · ${cardLabel}` : p.metodo_pago ? ` · ${p.metodo_pago}` : ''}`,
        isApplePay: (p.origen || '').includes('apple') || (p.metodo_pago || '').toLowerCase().includes('apple'),
        active: true
      };
    });
    return [...rec, ...pun];
  }, [filteredRecurring, filteredPunctual, accountById]);

  // --- HANDLERS ---
  const handleQuickAddPunctual = async (e) => {
    e.preventDefault();
    const amt = parseEuro(quickAmount, NaN);
    if (!quickTitle.trim() || Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce concepto e importe válido');
      return;
    }
    try {
      setQuickSaving(true);
      const qAcc = accountById.get(quickAccountId);
      const qCard = qAcc?.cards?.find((c) => c.id === quickCardId) || qAcc?.cards?.[0] || null;
      await api.addPunctualExpense({
        titulo: quickTitle.trim(),
        importe: amt,
        categoria: quickCategory,
        fecha: getLocalISODate(),
        accountId: quickAccountId || 'acc-santander-prepago',
        cardId: qCard?.id || null,
        cardName: qCard ? `${qCard.name}${qCard.last4 && qCard.last4 !== 'UpOne' && qCard.last4 !== 'Monedero' ? ` ··${qCard.last4}` : ''}` : qAcc?.name || 'Apple Pay',
        metodo_pago: qCard ? `${qCard.name} (Apple Pay)` : (qAcc?.name || 'Apple Pay'),
        origen: 'app_rapido'
      });
      setQuickTitle('');
      setQuickAmount('');
      notify.success(`Gasto de ${formatMoney(amt)}€ cargado en ${qAcc?.name || 'cuenta'}`);
      await loadAllExpenses();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo registrar el gasto');
    } finally {
      setQuickSaving(false);
    }
  };

  const openCreateModal = (kind = 'recurring') => {
    setModalMode('create');
    setExpenseKind(kind);
    setEditingItem(null);
    const defaultAccId = accountFilter !== 'all' ? accountFilter : (kind === 'recurring' ? 'acc-sabadell' : 'acc-santander-prepago');
    const acc = accountById.get(defaultAccId);
    setForm({
      title: '',
      amount: '',
      category: kind === 'recurring' ? 'Suministros' : 'Alimentación',
      frequency: 'mensual',
      dayOfMonth: 1,
      monthOfYear: new Date().getMonth() + 1,
      startDate: currentMonth || getLocalISODate().slice(0, 7),
      date: getLocalISODate(),
      accountId: defaultAccId,
      cardId: acc?.cards?.[0]?.id || '',
      paymentMethod: acc?.cards?.[0]?.name || 'Apple Pay',
      notes: '',
      activeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      customMonthsEnabled: false
    });
    setModalOpen(true);
  };

  const openEditRecurring = (exp) => {
    setModalMode('edit');
    setExpenseKind('recurring');
    setEditingItem(exp);
    const hasCustom = exp.frequency === 'mensual' && Array.isArray(exp.activeMonths) && exp.activeMonths.length > 0 && exp.activeMonths.length < 12;
    setForm({
      title: exp.title || '',
      amount: String(exp.amount || ''),
      category: exp.category || 'General',
      frequency: exp.frequency || 'mensual',
      dayOfMonth: exp.dayOfMonth || 1,
      monthOfYear: exp.monthOfYear || 1,
      startDate: (exp.startDate || '').slice(0, 7) || currentMonth,
      date: getLocalISODate(),
      accountId: exp.accountId || 'acc-sabadell',
      cardId: exp.cardId || '',
      paymentMethod: exp.paymentMethod || 'Recibo Domiciliado',
      notes: exp.notes || '',
      activeMonths: hasCustom ? exp.activeMonths : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      customMonthsEnabled: hasCustom
    });
    setModalOpen(true);
  };

  const openEditPunctual = (p) => {
    setModalMode('edit');
    setExpenseKind('punctual');
    setEditingItem(p);
    setForm({
      title: p.titulo || '',
      amount: String(p.importe || ''),
      category: p.categoria || 'Gastos Puntuales',
      frequency: 'puntual',
      dayOfMonth: 1,
      monthOfYear: 1,
      startDate: currentMonth,
      date: (p.fecha || getLocalISODate()).slice(0, 10),
      accountId: p.accountId || p.account_id || 'acc-upone',
      cardId: p.cardId || p.card_id || '',
      paymentMethod: p.metodo_pago || 'Apple Pay',
      notes: p.notas || '',
      activeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      customMonthsEnabled: false
    });
    setModalOpen(true);
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    const amt = parseEuro(form.amount, NaN);
    if (!form.title.trim() || Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce concepto e importe válido');
      return;
    }

    const chosenAcc = accountById.get(form.accountId);
    const chosenCard = form.cardId ? chosenAcc?.cards?.find((c) => c.id === form.cardId) : null;
    const computedCardName = chosenCard
      ? `${chosenCard.name}${chosenCard.last4 && chosenCard.last4 !== 'UpOne' && chosenCard.last4 !== 'Monedero' ? ` ··${chosenCard.last4}` : ''}`
      : null;

    try {
      if (expenseKind === 'recurring') {
        const payload = {
          title: form.title.trim(),
          amount: amt,
          type: 'gasto',
          category: form.category,
          frequency: form.frequency,
          dayOfMonth: Math.min(31, Math.max(1, parseInt(form.dayOfMonth, 10) || 1)),
          monthOfYear: Number(form.monthOfYear) || 1,
          startDate: form.startDate || currentMonth,
          accountId: form.accountId || 'acc-sabadell',
          bank: chosenAcc?.name || 'Banco Sabadell',
          cardId: chosenCard?.id || null,
          cardName: computedCardName || (chosenAcc?.name || 'Recibo Domiciliado'),
          paymentMethod: computedCardName || form.paymentMethod || 'Recibo Domiciliado',
          activeMonths: form.frequency === 'mensual' && form.customMonthsEnabled ? form.activeMonths : null,
          notes: form.notes || ''
        };
        if (modalMode === 'edit' && editingItem) {
          await api.updateFinanceTransaction(editingItem.id, payload);
          notify.success('Gasto fijo actualizado');
        } else {
          await api.addFinanceTransaction(payload);
          notify.success('Gasto fijo creado');
        }
      } else {
        const payload = {
          titulo: form.title.trim(),
          importe: amt,
          categoria: form.category,
          fecha: form.date || getLocalISODate(),
          accountId: form.accountId || 'acc-santander-prepago',
          cardId: chosenCard?.id || null,
          cardName: computedCardName || chosenAcc?.name || form.paymentMethod,
          metodo_pago: computedCardName || form.paymentMethod || 'Apple Pay',
          notas: form.notes || ''
        };
        if (modalMode === 'edit' && editingItem) {
          await api.updatePunctualExpense(editingItem.id, payload);
          notify.success('Ticket puntual actualizado');
        } else {
          await api.addPunctualExpense(payload);
          notify.success('Ticket puntual registrado');
        }
      }
      setModalOpen(false);
      await loadAllExpenses();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando gasto');
    }
  };

  const handleToggleActive = async (exp) => {
    try {
      await api.toggleTransactionActive(exp.id);
      notify.info(exp.active === false ? `«${exp.title}» reactivado` : `«${exp.title}» pausado`);
      await loadAllExpenses();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo cambiar el estado');
    }
  };

  const handleDelete = async (id, title, isPunctual) => {
    const ok = await confirmDialog({
      title: 'Eliminar gasto',
      message: `¿Eliminar «${title}» de forma permanente?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    try {
      if (isPunctual) await api.deletePunctualExpense(id);
      else await api.deleteFinanceTransaction(id);
      notify.info(`«${title}» eliminado`);
      await loadAllExpenses();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error al eliminar');
    }
  };

  const handleCopy = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    notify.success('Copiado al portapapeles');
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleSendTestWebhook = async (e) => {
    e.preventDefault();
    const amt = parseEuro(testPayload.importe, NaN);
    if (!testPayload.titulo.trim() || Number.isNaN(amt) || amt <= 0) return;
    try {
      setTestSending(true);
      await api.addPunctualExpense({
        ...testPayload,
        importe: amt,
        fecha: getLocalISODate(),
        origen: 'atajos_apple'
      });
      notify.success('Gasto de prueba guardado en Neon PostgreSQL');
      await loadAllExpenses();
      onDataChanged?.();
    } catch (err) {
      notify.error(err.message || 'Error enviando prueba');
    } finally {
      setTestSending(false);
    }
  };

  const toggleActiveMonth = (mNum) => {
    setForm((prev) => {
      const exists = prev.activeMonths.includes(mNum);
      if (exists && prev.activeMonths.length === 1) return prev;
      const next = exists ? prev.activeMonths.filter((m) => m !== mNum) : [...prev.activeMonths, mNum].sort((a, b) => a - b);
      return { ...prev, activeMonths: next, customMonthsEnabled: next.length < 12 };
    });
  };

  return (
    <div className="space-y-5">
      {/* 1. RESUMEN KPI DE GASTOS */}
      <div className="atelier-plate rounded-[24px] overflow-hidden grid grid-cols-1 sm:grid-cols-3 gap-px bg-line">
        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ochre font-bold block">
            Fijos & Seguros (Media/mes)
          </span>
          <p className="font-mono text-[clamp(1.1rem,4.5vw,1.5rem)] font-bold text-ink tabular whitespace-nowrap mt-1">
            -{formatMoney(metrics.recurringMonthlyAvg)}€
          </p>
          <span className="text-[11px] text-ink-muted">{recurringExpenses.length} recibos periódicos (sin hipoteca)</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-signal font-bold block">
            Tickets / Apple Pay ({currentMonth})
          </span>
          <p className="font-mono text-[clamp(1.1rem,4.5vw,1.5rem)] font-bold text-signal tabular whitespace-nowrap mt-1">
            -{formatMoney(metrics.punctualThisMonth)}€
          </p>
          <span className="text-[11px] text-ink-muted">{metrics.punctualThisMonthCount} tickets este mes · {punctualExpenses.length} histórico</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted font-bold block">
            Total Gasto Estimado Mes
          </span>
          <p className="font-mono text-[clamp(1.1rem,4.5vw,1.5rem)] font-bold text-ink tabular whitespace-nowrap mt-1">
            -{formatMoney(metrics.totalEstimated)}€
          </p>
          <span className="text-[11px] text-ink-muted">Fijos prorrateados + puntuales del mes</span>
        </div>
      </div>

      {/* 2. BARRA DE APUNTE RÁPIDO TÁCTIL (1 TOQUE) */}
      {activeTab !== 'shortcuts' && (
        <section className="atelier-plate p-4 sm:p-5 rounded-[22px] space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-signal" />
              Apunte rápido de ticket hoy
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip.title}
                  type="button"
                  onClick={() => {
                    setQuickTitle(chip.title);
                    setQuickCategory(chip.category);
                    if (chip.amount) setQuickAmount(chip.amount);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-recessed hover:bg-ink hover:text-plate border border-line text-xs font-semibold text-ink-secondary transition-colors whitespace-nowrap touch-press"
                >
                  {chip.title}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleQuickAddPunctual} className="grid grid-cols-2 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Concepto (ej: Mercadona, Gasolina...)"
              className="col-span-2 sm:col-span-4 min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
            <input
              type="text"
              inputMode="decimal"
              value={quickAmount}
              onChange={(e) => setQuickAmount(e.target.value)}
              placeholder="Importe €"
              className="col-span-1 sm:col-span-2 min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
            />
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value)}
              className="col-span-1 sm:col-span-2 min-h-[46px] px-3 rounded-xl atelier-input text-xs font-semibold"
            >
              {allCategoriesList.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={quickAccountId}
              onChange={(e) => {
                setQuickAccountId(e.target.value);
                setQuickCardId('');
              }}
              className="col-span-2 sm:col-span-2 min-h-[46px] px-3 rounded-xl atelier-input text-xs font-semibold"
              title="Cuenta o tarjeta"
            >
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.name}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={quickSaving}
              className="col-span-2 sm:col-span-2 min-h-[46px] rounded-xl bg-signal text-[#FAF8F3] hover:opacity-90 font-semibold text-sm flex items-center justify-center gap-1.5 touch-press disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Apuntar</span>
            </button>
          </form>
        </section>
      )}

      {/* 3. SUB-PESTAÑAS + BOTÓN NUEVO GASTO FIJO */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: `Todos (${unifiedAll.length})`, icon: Layers },
            { id: 'recurring', label: `Fijos (${filteredRecurring.length})`, icon: Repeat },
            { id: 'punctual', label: `Tickets / Apple Pay (${filteredPunctual.length})`, icon: Zap },
            { id: 'shortcuts', label: 'Atajos iOS', icon: Smartphone }
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 flex-shrink-0 transition-colors touch-press ${
                  active ? 'bg-plate text-ink border border-line-strong shadow-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-signal' : ''}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => openCreateModal(activeTab === 'punctual' ? 'punctual' : 'recurring')}
          className="min-h-[46px] px-4 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo Gasto Fijo / Ticket</span>
        </button>
      </div>

      {/* 4. FILTRO POR CUENTA + BÚSQUEDA + CATEGORÍA (NO EN ATAJOS) */}
      {activeTab !== 'shortcuts' && (
        <div className="space-y-2.5">
          {bankAccounts.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setAccountFilter('all')}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border flex-shrink-0 touch-press ${
                  accountFilter === 'all' ? 'bg-ink text-plate border-ink' : 'bg-plate text-ink-secondary border-line'
                }`}
              >
                Todas las cuentas
              </button>
              {bankAccounts.map((acc) => {
                const active = accountFilter === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setAccountFilter(active ? 'all' : acc.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border flex items-center gap-2 flex-shrink-0 touch-press ${
                      active ? 'bg-ink text-plate border-ink' : 'bg-plate text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: acc.color || '#0084C9' }} />
                    <span>{acc.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          <div className="relative md:w-72">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar comercio, seguro o nota..."
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl atelier-input text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-ink-muted hover:text-ink flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex-shrink-0 border touch-press ${
                categoryFilter === 'all' ? 'bg-ink text-plate border-ink' : 'bg-plate text-ink-secondary border-line'
              }`}
            >
              Todas
            </button>
            {allCategoriesList.slice(0, 10).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(categoryFilter === cat ? 'all' : cat)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex-shrink-0 border touch-press ${
                  categoryFilter === cat ? 'bg-signal text-[#FAF8F3] border-signal' : 'bg-plate text-ink-secondary border-line hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          </div>
        </div>
      )}

      {/* 5. CONTENIDO SEGÚN SUB-PESTAÑA */}
      {activeTab === 'shortcuts' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 atelier-plate rounded-[24px] p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-cobalt-soft text-cobalt flex items-center justify-center flex-shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-editorial text-2xl text-ink leading-tight">
                  Atajos de Apple & Apple Pay
                </h3>
                <p className="text-xs text-ink-secondary mt-1">
                  Registra tickets automáticamente al pagar con iPhone/Apple Watch o dictándole a Siri. Todo entra directo a Neon PostgreSQL y al calendario.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
                Endpoint Webhook (POST)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookUrl}
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl atelier-input font-mono text-xs select-all"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(webhookUrl, 'url')}
                  className="min-h-[44px] px-4 rounded-xl bg-ink text-plate text-xs font-semibold flex items-center gap-1.5 touch-press flex-shrink-0"
                >
                  {copiedKey === 'url' ? <Check className="w-4 h-4 text-moss" /> : <Copy className="w-4 h-4" />}
                  <span>Copiar</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold">
                  Cuerpo JSON
                </label>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      JSON.stringify(
                        { titulo: 'Mercadona', importe: 34.5, categoria: 'Alimentación', fecha: getLocalISODate(), metodo_pago: 'Apple Pay' },
                        null,
                        2
                      ),
                      'json'
                    )
                  }
                  className="text-xs font-semibold text-cobalt hover:underline"
                >
                  Copiar JSON
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-recessed border border-line font-mono text-xs text-ink overflow-x-auto">
{`{
  "titulo": "Mercadona / Café / Gasolina",
  "importe": 14.50,
  "categoria": "Alimentación",
  "fecha": "${getLocalISODate()}",
  "metodo_pago": "Apple Pay",
  "cuenta": "acc-santander-prepago",
  "tarjeta": "7520"
}`}
              </pre>
              <p className="text-[11px] text-ink-muted">
                Cuentas válidas: <code>acc-sabadell</code> (tarjetas <code>7010</code> / <code>6010</code>), <code>acc-santander-prepago</code> (<code>7520</code>), <code>acc-santander</code>, <code>acc-upone</code> y <code>acc-bankinter-irene</code>.
              </p>
            </div>
          </div>

          {/* Probador en vivo */}
          <form onSubmit={handleSendTestWebhook} className="lg:col-span-5 atelier-plate rounded-[24px] p-5 sm:p-6 space-y-3.5">
            <h4 className="font-editorial text-2xl text-ink leading-tight">Probar envío a Neon</h4>
            <p className="text-xs text-ink-muted">Simula una llamada real del atajo de Apple Pay.</p>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Concepto</label>
              <input
                type="text"
                required
                value={testPayload.titulo}
                onChange={(e) => setTestPayload({ ...testPayload, titulo: e.target.value })}
                className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe (€)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={testPayload.importe}
                  onChange={(e) => setTestPayload({ ...testPayload, importe: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
                <select
                  value={testPayload.categoria}
                  onChange={(e) => setTestPayload({ ...testPayload, categoria: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl atelier-input text-xs font-semibold"
                >
                  {allCategoriesList.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={testSending}
              className="w-full min-h-touch rounded-xl bg-ink text-plate font-semibold text-sm flex items-center justify-center gap-2 touch-press disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{testSending ? 'Enviando...' : 'Enviar gasto de prueba'}</span>
            </button>
          </form>
        </div>
      ) : loading && unifiedAll.length === 0 ? (
        <div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />
      ) : (
        <div className="space-y-4">
          {/* Mini barras interactivas de categorías cuando hay tickets puntuales */}
          {(activeTab === 'punctual' || activeTab === 'all') && metrics.topCategories.length > 0 && (
            <div className="atelier-plate p-4 sm:p-5 rounded-[22px] space-y-2.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
                Distribución histórica de tickets — toca para filtrar
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {metrics.topCategories.map((c) => {
                  const active = categoryFilter === c.name;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setCategoryFilter(active ? 'all' : c.name)}
                      className={`p-3 rounded-xl border text-left space-y-1.5 transition-colors touch-press ${
                        active ? 'bg-signal-soft border-signal' : 'bg-recessed/55 border-line hover:border-line-strong'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <span className="font-bold text-ink leading-snug break-words">{c.name}</span>
                        <span className="font-mono font-bold text-signal tabular whitespace-nowrap flex-shrink-0">
                          -{formatMoney(c.amount)}€
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-plate overflow-hidden">
                        <div className="h-full bg-signal rounded-full" style={{ width: `${Math.max(4, c.pct)}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* LISTADO PRINCIPAL */}
          {activeTab === 'recurring' ? (
            <div className="space-y-2.5">
              {filteredRecurring.length === 0 ? (
                <div className="atelier-plate p-8 rounded-2xl text-center text-sm text-ink-muted">
                  No hay gastos fijos con estos filtros.
                </div>
              ) : (
                filteredRecurring.map((exp) => {
                  const showMonthsStrip =
                    exp.frequency === 'mensual' &&
                    Array.isArray(exp.activeMonths) &&
                    exp.activeMonths.length > 0 &&
                    exp.activeMonths.length < 12;

                  return (
                    <div
                      key={exp.id}
                      className={`atelier-plate p-4 sm:p-5 rounded-[22px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        exp.active === false ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-bold text-ink">{exp.title}</span>
                          <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-recessed text-ink-secondary border border-line">
                            {exp.category || 'General'}
                          </span>
                          {accountById.get(exp.accountId || 'acc-sabadell') && (
                            <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-recessed text-ink border border-line flex items-center gap-1">
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: accountById.get(exp.accountId || 'acc-sabadell').color }}
                              />
                              {exp.cardName && exp.cardName !== 'Recibo Domiciliado'
                                ? exp.cardName
                                : accountById.get(exp.accountId || 'acc-sabadell').name}
                            </span>
                          )}
                          {exp.active === false && (
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-ochre-soft text-ochre font-bold">
                              Pausado
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-ink-muted">{describeFrequency(exp)}</p>

                        {showMonthsStrip && (
                          <div className="flex items-center gap-1 pt-1 flex-wrap">
                            {MONTHS.map((m) => {
                              const on = exp.activeMonths.includes(m.num);
                              return (
                                <span
                                  key={m.num}
                                  className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded font-bold ${
                                    on ? 'bg-ochre-soft text-ochre' : 'bg-recessed text-ink-muted opacity-40'
                                  }`}
                                >
                                  {m.short}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2.5 flex-shrink-0">
                        <span className="font-mono text-lg font-bold text-signal tabular">
                          -{formatMoney(exp.amount)}€
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(exp)}
                            className="min-w-[42px] min-h-[42px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                            title={exp.active === false ? 'Reactivar' : 'Pausar'}
                          >
                            {exp.active === false ? <Play className="w-4 h-4 text-moss" /> : <Pause className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditRecurring(exp)}
                            className="min-w-[42px] min-h-[42px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                            aria-label={`Editar ${exp.title}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(exp.id, exp.title, false)}
                            className="min-w-[42px] min-h-[42px] rounded-xl bg-recessed border border-line text-ink-muted hover:text-signal flex items-center justify-center touch-press"
                            aria-label={`Eliminar ${exp.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="atelier-plate rounded-[22px] divide-y divide-line overflow-hidden">
              {(activeTab === 'punctual' ? unifiedAll.filter((u) => u.kind === 'punctual') : unifiedAll).length === 0 ? (
                <div className="p-8 text-center text-sm text-ink-muted">No hay gastos que coincidan con el filtro.</div>
              ) : (
                (activeTab === 'punctual' ? unifiedAll.filter((u) => u.kind === 'punctual') : unifiedAll).map((item) => {
                  const isRec = item.kind === 'recurring';
                  return (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className={`px-3.5 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-recessed/40 transition-colors ${
                        !item.active ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border mt-0.5 ${
                            isRec
                              ? 'bg-ochre-soft text-ochre border-ochre/30'
                              : 'bg-signal-soft text-signal border-signal/30'
                          }`}
                        >
                          {isRec ? <Repeat className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-ink leading-snug break-words">{item.title}</p>
                            <span className="sm:hidden font-mono text-sm font-bold text-signal tabular whitespace-nowrap flex-shrink-0">
                              -{formatMoney(item.amount)}€
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1">
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-recessed text-ink-secondary border border-line">
                              {item.category}
                            </span>
                            {item.accountName && (
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-recessed text-ink border border-line flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: item.accountColor }} />
                                {item.cardLabel || item.accountName}
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-ink-muted mt-1 leading-snug break-words">{item.meta}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 flex-shrink-0">
                        <span className="hidden sm:inline font-mono text-base font-bold text-signal tabular whitespace-nowrap">
                          -{formatMoney(item.amount)}€
                        </span>
                        <button
                          type="button"
                          onClick={() => (isRec ? openEditRecurring(item.raw) : openEditPunctual(item.raw))}
                          className="min-w-[42px] min-h-[42px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                          aria-label={`Editar ${item.title}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id, item.title, !isRec)}
                          className="min-w-[42px] min-h-[42px] rounded-xl bg-recessed border border-line text-ink-muted hover:text-signal flex items-center justify-center touch-press"
                          aria-label={`Eliminar ${item.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL UNIFICADO: CREAR / EDITAR GASTO FIJO O PUNTUAL */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={modalMode === 'edit' ? `Editar ${expenseKind === 'recurring' ? 'Gasto Fijo' : 'Ticket Puntual'}` : 'Nuevo Gasto'}
        subtitle="Configura recibos periódicos o edita un ticket de Apple Pay"
      >
        <form onSubmit={handleSaveModal} className="space-y-4">
          {modalMode === 'create' && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-recessed border border-line">
              <button
                type="button"
                onClick={() => setExpenseKind('recurring')}
                className={`min-h-[42px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 touch-press ${
                  expenseKind === 'recurring' ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Fijo / Periódico</span>
              </button>
              <button
                type="button"
                onClick={() => setExpenseKind('punctual')}
                className={`min-h-[42px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 touch-press ${
                  expenseKind === 'punctual' ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Puntual / Ticket</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Concepto *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ej: Seguro Coche, Luz, Mercadona..."
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe (€) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="45,50"
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              >
                {allCategoriesList.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {expenseKind === 'recurring' ? (
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Frecuencia</label>
                <select
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
                >
                  <option value="mensual">Mensual</option>
                  <option value="trimestral">Trimestral</option>
                  <option value="semestral">Semestral</option>
                  <option value="anual">Anual</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Fecha</label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Cuenta bancaria / Monedero</label>
              <select
                value={form.accountId}
                onChange={(e) => {
                  const nextAcc = accountById.get(e.target.value);
                  setForm({
                    ...form,
                    accountId: e.target.value,
                    cardId: nextAcc?.cards?.[0]?.id || ''
                  });
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-semibold"
              >
                {bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatMoney(acc.balance)}€)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Tarjeta / Medio asociado</label>
              <select
                value={form.cardId}
                onChange={(e) => setForm({ ...form, cardId: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              >
                <option value="">Recibo domiciliado / Cuenta directa</option>
                {(accountById.get(form.accountId)?.cards || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.last4 && c.last4 !== 'UpOne' && c.last4 !== 'Monedero' ? ` ··${c.last4}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {expenseKind === 'recurring' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Día de cargo</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={form.dayOfMonth}
                    onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })}
                    className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
                  />
                </div>
                {form.frequency !== 'mensual' ? (
                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">Mes de cargo</label>
                    <select
                      value={form.monthOfYear}
                      onChange={(e) => setForm({ ...form, monthOfYear: Number(e.target.value) })}
                      className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
                    >
                      {MONTHS.map((m) => (
                        <option key={m.num} value={m.num}>{m.full}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">Inicio</label>
                    <input
                      type="month"
                      value={form.startDate}
                      onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                      className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
                    />
                  </div>
                )}
              </div>

              {form.frequency === 'mensual' && (
                <div className="p-3.5 rounded-2xl bg-recessed border border-line space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink flex items-center gap-1.5">
                      <CalendarRange className="w-3.5 h-3.5 text-ochre" />
                      Meses activos ({form.activeMonths.length}/12)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          activeMonths: prev.activeMonths.length === 10 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                          customMonthsEnabled: prev.activeMonths.length !== 10
                        }))
                      }
                      className="font-mono text-[10.5px] font-bold text-ochre underline"
                    >
                      {form.activeMonths.length === 10 ? 'Activar los 12' : 'Preajuste 10 meses'}
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {MONTHS.map((m) => {
                      const on = form.activeMonths.includes(m.num);
                      return (
                        <button
                          key={m.num}
                          type="button"
                          onClick={() => toggleActiveMonth(m.num)}
                          className={`min-h-[38px] rounded-lg font-mono text-[11px] font-bold border touch-press ${
                            on ? 'bg-ochre text-[#FAF8F3] border-ochre' : 'bg-plate text-ink-muted border-line'
                          }`}
                        >
                          {m.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : null}

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Notas</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
