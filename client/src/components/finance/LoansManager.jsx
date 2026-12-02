import React, { useState, useEffect, useMemo } from 'react';
import {
  Landmark,
  Plus,
  Calculator,
  Trash2,
  Edit3,
  Users,
  HandCoins,
  Home,
  Car,
  ChevronDown,
  ChevronUp,
  History
} from 'lucide-react';
import Modal from '../Modal';
import { notify, confirmDialog } from '../feedback/feedback';
import { formatMoney, parseEuro, getLocalISODate, round2 } from '../../utils/format';

export default function LoansManager({ api, onRefresh }) {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedHistory, setExpandedHistory] = useState({});

  // Modales
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState(null);
  const [repayModalLoan, setRepayModalLoan] = useState(null);
  const [simModalLoan, setSimModalLoan] = useState(null);

  const [loanForm, setLoanForm] = useState({
    name: '',
    type: 'hipoteca',
    bank: '',
    initialAmount: '',
    currentBalance: '',
    interestRate: '1.95',
    interestType: 'fijo',
    monthlyPayment: '',
    dayOfMonth: 1,
    startDate: getLocalISODate().slice(0, 7),
    endDate: '',
    termYears: 30,
    propertyValue: '',
    notes: ''
  });

  const [repayForm, setRepayForm] = useState({
    amount: '',
    date: getLocalISODate(),
    notes: 'Devolución extraordinaria',
    registerExpense: true
  });

  const [simAmount, setSimAmount] = useState(5000);
  const [simMode, setSimMode] = useState('reduce_term');
  const [simResult, setSimResult] = useState(null);
  const [simLoading, setSimLoading] = useState(false);

  useEffect(() => {
    loadLoans();
  }, []);

  const loadLoans = async () => {
    try {
      setLoading(true);
      const data = await api.getLoans();
      setLoans(Array.isArray(data) ? data : []);
    } catch (err) {
      notify.error(err.message || 'Error cargando préstamos');
    } finally {
      setLoading(false);
    }
  };

  // Ejecutar simulación al abrir o cambiar importe/modo
  useEffect(() => {
    if (!simModalLoan || simAmount <= 0) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setSimLoading(true);
        const res = await api.simulateLoanAmortization(simModalLoan.id, simAmount, simMode);
        if (!cancelled) setSimResult(res);
      } catch (err) {
        if (!cancelled) setSimResult(null);
      } finally {
        if (!cancelled) setSimLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [simModalLoan, simAmount, simMode, api]);

  const summary = useMemo(() => {
    const totalPending = round2(loans.reduce((s, l) => s + parseEuro(l.currentBalance, 0), 0));
    const totalInitial = round2(loans.reduce((s, l) => s + parseEuro(l.initialAmount, 0), 0));
    const totalAmortized = round2(Math.max(0, totalInitial - totalPending));
    const totalMonthly = round2(loans.reduce((s, l) => s + parseEuro(l.monthlyPayment, 0), 0));
    const pctAmortized = totalInitial > 0 ? Math.round((totalAmortized / totalInitial) * 100) : 0;
    return { totalPending, totalInitial, totalAmortized, totalMonthly, pctAmortized };
  }, [loans]);

  const openNewLoan = () => {
    setEditingLoan(null);
    setLoanForm({
      name: '',
      type: 'hipoteca',
      bank: '',
      initialAmount: '',
      currentBalance: '',
      interestRate: '2.00',
      interestType: 'fijo',
      monthlyPayment: '',
      dayOfMonth: 1,
      startDate: getLocalISODate().slice(0, 7),
      endDate: '',
      termYears: 25,
      propertyValue: '',
      notes: ''
    });
    setFormModalOpen(true);
  };

  const openEditLoan = (loan) => {
    setEditingLoan(loan);
    setLoanForm({
      name: loan.name || '',
      type: loan.type || (loan.isFamilyLoan ? 'familiar' : 'hipoteca'),
      bank: loan.bank || '',
      initialAmount: String(loan.initialAmount || ''),
      currentBalance: String(loan.currentBalance ?? loan.initialAmount ?? ''),
      interestRate: String(loan.interestRate ?? 0),
      interestType: loan.interestType || 'fijo',
      monthlyPayment: String(loan.monthlyPayment ?? 0),
      dayOfMonth: loan.dayOfMonth || 1,
      startDate: (loan.startDate || '').slice(0, 7),
      endDate: (loan.endDate || '').slice(0, 7),
      termYears: loan.termYears || 25,
      propertyValue: loan.propertyValue ? String(loan.propertyValue) : '',
      notes: loan.notes || ''
    });
    setFormModalOpen(true);
  };

  const handleSaveLoan = async (e) => {
    e.preventDefault();
    const isFamily = loanForm.type === 'familiar';
    const initAmt = parseEuro(loanForm.initialAmount, NaN);
    if (!loanForm.name.trim() || Number.isNaN(initAmt) || initAmt <= 0) {
      notify.warning('Introduce nombre y capital inicial válido');
      return;
    }

    const payload = {
      name: loanForm.name.trim(),
      type: loanForm.type,
      isFamilyLoan: isFamily,
      bank: isFamily ? loanForm.bank || 'Padres / Familia' : loanForm.bank,
      initialAmount: initAmt,
      currentBalance: parseEuro(loanForm.currentBalance || loanForm.initialAmount, initAmt),
      interestRate: isFamily ? 0 : parseEuro(loanForm.interestRate, 0),
      interestType: loanForm.interestType,
      monthlyPayment: isFamily ? 0 : parseEuro(loanForm.monthlyPayment, 0),
      dayOfMonth: parseInt(loanForm.dayOfMonth, 10) || 1,
      startDate: loanForm.startDate,
      endDate: loanForm.endDate || null,
      termYears: isFamily ? null : Number(loanForm.termYears) || 25,
      propertyValue: loanForm.propertyValue ? parseEuro(loanForm.propertyValue, null) : null,
      notes: loanForm.notes || '',
      autoCreateTransaction: !isFamily
    };

    try {
      if (editingLoan) {
        await api.updateLoan(editingLoan.id, payload);
        notify.success('Préstamo actualizado');
      } else {
        await api.addLoan(payload);
        notify.success('Préstamo creado');
      }
      setFormModalOpen(false);
      await loadLoans();
      onRefresh?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando préstamo');
    }
  };

  const handleDeleteLoan = async (loan) => {
    const ok = await confirmDialog({
      title: 'Eliminar préstamo',
      message: `¿Eliminar «${loan.name}» y su cuota asociada del calendario?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteLoan(loan.id);
      notify.info(`«${loan.name}» eliminado`);
      await loadLoans();
      onRefresh?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar');
    }
  };

  const handleSaveRepayment = async (e) => {
    e.preventDefault();
    const amt = parseEuro(repayForm.amount, NaN);
    if (!repayModalLoan || Number.isNaN(amt) || amt <= 0) {
      notify.warning('Introduce un importe válido a amortizar');
      return;
    }
    try {
      await api.addLoanRepayment(repayModalLoan.id, {
        amount: amt,
        date: repayForm.date,
        notes: repayForm.notes,
        registerExpense: repayForm.registerExpense
      });
      setRepayModalLoan(null);
      notify.success(`Amortización de ${formatMoney(amt)}€ registrada`);
      await loadLoans();
      onRefresh?.();
    } catch (err) {
      notify.error(err.message || 'Error registrando pago');
    }
  };

  const handleDeleteRepayment = async (loanId, repId) => {
    const ok = await confirmDialog({
      title: 'Eliminar devolución',
      message: '¿Anular esta amortización? Se reajustará el capital pendiente.',
      confirmText: 'Anular',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteLoanRepayment(loanId, repId);
      notify.info('Devolución anulada');
      await loadLoans();
      onRefresh?.();
    } catch (err) {
      notify.error(err.message || 'Error al anular');
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. RESUMEN DE DEUDA Y AMORTIZACIÓN */}
      <div className="atelier-plate rounded-[24px] overflow-hidden grid grid-cols-1 sm:grid-cols-3 gap-px bg-line">
        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
            Capital Pendiente Total
          </span>
          <p className="font-mono text-[clamp(1.1rem,4.5vw,1.55rem)] font-bold text-ink tabular whitespace-nowrap mt-1">
            {formatMoney(summary.totalPending)}€
          </p>
          <span className="text-[11px] text-ink-muted">De {formatMoney(summary.totalInitial)}€ originales</span>
        </div>

        <div className="bg-plate p-3.5 sm:p-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-moss font-bold block">
            Amortizado ({summary.pctAmortized}%)
          </span>
          <p className="font-mono text-[clamp(1.1rem,4.5vw,1.55rem)] font-bold text-moss tabular whitespace-nowrap mt-1">
            {formatMoney(summary.totalAmortized)}€
          </p>
          <div className="h-1.5 rounded-full bg-recessed overflow-hidden mt-2">
            <div className="h-full bg-moss rounded-full" style={{ width: `${Math.max(2, summary.pctAmortized)}%` }} />
          </div>
        </div>

        <div className="bg-plate p-3.5 sm:p-5 flex items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ochre font-bold block">
              Cuota Mensual Total
            </span>
            <p className="font-mono text-[clamp(1.1rem,4.5vw,1.55rem)] font-bold text-ochre tabular whitespace-nowrap mt-1">
              -{formatMoney(summary.totalMonthly)}€
            </p>
            <span className="text-[11px] text-ink-muted">{loans.length} préstamos registrados</span>
          </div>
          <button
            type="button"
            onClick={openNewLoan}
            className="min-h-[46px] px-4 rounded-xl bg-ink text-plate text-xs font-semibold flex items-center gap-1.5 touch-press flex-shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo</span>
          </button>
        </div>
      </div>

      {/* 2. TARJETAS DE PRÉSTAMOS E HIPOTECAS */}
      {loading && loans.length === 0 ? (
        <div className="h-52 rounded-3xl bg-plate border border-line animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {loans.map((loan) => {
            const isFamily = Boolean(loan.isFamilyLoan || loan.type === 'familiar');
            const initial = parseEuro(loan.initialAmount, 0);
            const pending = parseEuro(loan.currentBalance, 0);
            const paid = round2(Math.max(0, initial - pending));
            const pct = initial > 0 ? Math.min(100, Math.round((paid / initial) * 100)) : 0;
            const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];
            const isOpenHist = Boolean(expandedHistory[loan.id]);

            return (
              <article key={loan.id} className="atelier-plate rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                          isFamily
                            ? 'bg-moss-soft text-moss border-moss/30'
                            : 'bg-plum-soft text-plum border-plum/30'
                        }`}
                      >
                        {isFamily ? <Users className="w-5 h-5" /> : loan.type === 'coche' ? <Car className="w-5 h-5" /> : <Home className="w-5 h-5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-editorial text-2xl text-ink leading-tight break-words">{loan.name}</h4>
                          <span className={`font-mono text-[10px] uppercase font-bold px-2 py-0.5 rounded-md ${isFamily ? 'bg-moss-soft text-moss' : 'bg-plum-soft text-plum'}`}>
                            {isFamily ? 'Familiar 0%' : `${loan.interestRate || 0}% ${loan.interestType || 'fijo'}`}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-ink-muted mt-0.5">
                          {loan.bank || 'Entidad'} · Inicio {loan.startDate || '—'}
                          {loan.endDate ? ` → ${loan.endDate}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditLoan(loan)}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-recessed border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                        aria-label={`Editar ${loan.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLoan(loan)}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-recessed border border-line text-ink-muted hover:text-signal flex items-center justify-center touch-press"
                        aria-label={`Eliminar ${loan.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Barra de progreso de capital */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-recessed/65 border border-line space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted block">
                          Pendiente
                        </span>
                        <span className="font-mono text-[clamp(1.15rem,4.5vw,1.5rem)] font-bold text-ink tabular whitespace-nowrap">
                          {formatMoney(pending)}€
                        </span>
                      </div>
                      {!isFamily && Number(loan.monthlyPayment) > 0 && (
                        <div className="text-right">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-ochre font-bold block">
                            Cuota mensual
                          </span>
                          <span className="font-mono text-base sm:text-lg font-bold text-ochre tabular whitespace-nowrap">
                            {formatMoney(loan.monthlyPayment)}€
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="h-2.5 rounded-full bg-plate border border-line overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${isFamily ? 'bg-moss' : 'bg-plum'}`}
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted tabular">
                      <span>Pagado: <strong className="text-moss">{formatMoney(paid)}€</strong> ({pct}%)</span>
                      <span>Inicial: {formatMoney(initial)}€</span>
                    </div>
                  </div>
                </div>

                {/* Acciones táctiles */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRepayModalLoan(loan);
                        setRepayForm({
                          amount: '',
                          date: getLocalISODate(),
                          notes: isFamily ? `Devolución ${loan.name}` : 'Amortización anticipada',
                          registerExpense: true
                        });
                      }}
                      className="min-h-[46px] px-4 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs flex items-center justify-center gap-2 touch-press"
                    >
                      <HandCoins className="w-4 h-4" />
                      <span>{isFamily ? 'Registrar Devolución' : 'Amortizar Capital'}</span>
                    </button>

                    {!isFamily && (
                      <button
                        type="button"
                        onClick={() => {
                          setSimModalLoan(loan);
                          setSimAmount(Math.min(10000, Math.max(1000, Math.round(pending * 0.05 / 1000) * 1000 || 5000)));
                          setSimMode('reduce_term');
                        }}
                        className="min-h-[46px] px-4 rounded-xl bg-recessed hover:bg-elevated border border-line-strong text-ink font-semibold text-xs flex items-center justify-center gap-2 touch-press"
                      >
                        <Calculator className="w-4 h-4 text-plum" />
                        <span>Simular Amortización</span>
                      </button>
                    )}
                  </div>

                  {repayments.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedHistory((p) => ({ ...p, [loan.id]: !p[loan.id] }))}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-recessed/60 text-xs font-semibold text-ink-secondary flex items-center justify-between"
                      >
                        <span className="flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5" />
                          Historial de entregas ({repayments.length})
                        </span>
                        {isOpenHist ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      {isOpenHist && (
                        <div className="mt-2 space-y-1.5">
                          {repayments.map((rep) => (
                            <div
                              key={rep.id}
                              className="px-3 py-2 rounded-xl bg-recessed border border-line flex items-center justify-between text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-ink truncate">{rep.notes || 'Entrega'}</p>
                                <p className="font-mono text-[10.5px] text-ink-muted">{rep.date}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-moss tabular">
                                  -{formatMoney(rep.amount)}€
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRepayment(loan.id, rep.id)}
                                  className="min-w-[34px] min-h-[34px] rounded-lg text-ink-muted hover:text-signal flex items-center justify-center"
                                  aria-label="Anular devolución"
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
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL 1: SIMULADOR INTERACTIVO TÁCTIL DE AMORTIZACIÓN */}
      <Modal
        isOpen={Boolean(simModalLoan)}
        onClose={() => setSimModalLoan(null)}
        title={`Simulador · ${simModalLoan?.name || ''}`}
        subtitle="Arrastra el importe para comparar cuánto ahorras reduciendo plazo vs cuota"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-recessed border border-line">
            <button
              type="button"
              onClick={() => setSimMode('reduce_term')}
              className={`min-h-[42px] rounded-lg text-xs font-bold touch-press ${
                simMode === 'reduce_term' ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Reducir Plazo (más ahorro)
            </button>
            <button
              type="button"
              onClick={() => setSimMode('reduce_payment')}
              className={`min-h-[42px] rounded-lg text-xs font-bold touch-press ${
                simMode === 'reduce_payment' ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Reducir Cuota Mensual
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-recessed border border-line space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted">
                Aportación Extraordinaria
              </span>
              <span className="font-mono text-2xl font-bold text-ink tabular">
                {formatMoney(simAmount)}€
              </span>
            </div>

            <input
              type="range"
              min="1000"
              max={Math.min(100000, Math.max(20000, Math.round((simModalLoan?.currentBalance || 50000) * 0.5)))}
              step="500"
              value={simAmount}
              onChange={(e) => setSimAmount(Number(e.target.value))}
              className="w-full"
            />

            <div className="flex items-center gap-1.5 flex-wrap">
              {[2000, 5000, 10000, 20000, 30000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSimAmount(val)}
                  className={`min-h-[38px] px-3 rounded-lg font-mono text-xs font-bold border touch-press ${
                    simAmount === val ? 'bg-ink text-plate border-ink' : 'bg-plate text-ink-secondary border-line'
                  }`}
                >
                  {(val / 1000).toFixed(0)}k€
                </button>
              ))}
            </div>
          </div>

          {simResult && (
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-moss-soft border border-moss/30">
                <span className="font-mono text-[10px] uppercase tracking-wider text-moss font-bold block">
                  Intereses Ahorrados
                </span>
                <p className="font-mono text-2xl font-bold text-moss tabular mt-1">
                  +{formatMoney(simResult.interestSaved || 0)}€
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-plum-soft border border-plum/30">
                <span className="font-mono text-[10px] uppercase tracking-wider text-plum font-bold block">
                  {simMode === 'reduce_term' ? 'Tiempo Ahorrado' : 'Nueva Cuota'}
                </span>
                <p className="font-mono text-2xl font-bold text-plum tabular mt-1">
                  {simMode === 'reduce_term'
                    ? `${simResult.monthsSaved || 0} meses`
                    : `${formatMoney(simResult.newMonthlyPayment || 0)}€`}
                </p>
                {simMode === 'reduce_payment' && simResult.monthlySavings > 0 && (
                  <span className="font-mono text-[11px] text-moss font-bold">
                    -{formatMoney(simResult.monthlySavings)}€/mes
                  </span>
                )}
              </div>
            </div>
          )}

          {simLoading && (
            <p className="text-center font-mono text-xs text-ink-muted">Calculando cuadro francés...</p>
          )}
        </div>
      </Modal>

      {/* MODAL 2: REGISTRAR DEVOLUCIÓN / AMORTIZACIÓN */}
      <Modal
        isOpen={Boolean(repayModalLoan)}
        onClose={() => setRepayModalLoan(null)}
        title={`Amortizar · ${repayModalLoan?.name || ''}`}
        subtitle={`Capital pendiente actual: ${formatMoney(repayModalLoan?.currentBalance || 0)}€`}
      >
        <form onSubmit={handleSaveRepayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Importe (€) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="500,00"
                value={repayForm.amount}
                onChange={(e) => setRepayForm({ ...repayForm, amount: e.target.value })}
                className="w-full min-h-[48px] px-3.5 rounded-xl atelier-input text-lg font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Fecha</label>
              <input
                type="date"
                value={repayForm.date}
                onChange={(e) => setRepayForm({ ...repayForm, date: e.target.value })}
                className="w-full min-h-[48px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Concepto</label>
            <input
              type="text"
              value={repayForm.notes}
              onChange={(e) => setRepayForm({ ...repayForm, notes: e.target.value })}
              className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-recessed border border-line cursor-pointer">
            <span className="text-xs font-semibold text-ink">Registrar también como gasto puntual del mes</span>
            <input
              type="checkbox"
              checked={repayForm.registerExpense}
              onChange={(e) => setRepayForm({ ...repayForm, registerExpense: e.target.checked })}
              className="w-5 h-5 accent-[var(--accent-signal)]"
            />
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setRepayModalLoan(null)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Registrar pago
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: CREAR / EDITAR PRÉSTAMO */}
      <Modal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingLoan ? `Editar · ${editingLoan.name}` : 'Nuevo Préstamo o Hipoteca'}
        subtitle="Sincronizado automáticamente con el calendario mensual"
      >
        <form onSubmit={handleSaveLoan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Nombre *</label>
              <input
                type="text"
                required
                value={loanForm.name}
                onChange={(e) => setLoanForm({ ...loanForm, name: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Tipo</label>
              <select
                value={loanForm.type}
                onChange={(e) => setLoanForm({ ...loanForm, type: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              >
                <option value="hipoteca">Hipoteca</option>
                <option value="familiar">Préstamo Familiar (0%)</option>
                <option value="coche">Vehículo</option>
                <option value="personal">Personal</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Capital Inicial (€) *</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={loanForm.initialAmount}
                onChange={(e) => setLoanForm({ ...loanForm, initialAmount: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Pendiente Actual (€)</label>
              <input
                type="text"
                inputMode="decimal"
                value={loanForm.currentBalance}
                onChange={(e) => setLoanForm({ ...loanForm, currentBalance: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono font-bold"
              />
            </div>
          </div>

          {loanForm.type !== 'familiar' && (
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Cuota (€/mes)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={loanForm.monthlyPayment}
                  onChange={(e) => setLoanForm({ ...loanForm, monthlyPayment: e.target.value })}
                  className="w-full min-h-[46px] px-3 rounded-xl atelier-input text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Interés (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={loanForm.interestRate}
                  onChange={(e) => setLoanForm({ ...loanForm, interestRate: e.target.value })}
                  className="w-full min-h-[46px] px-3 rounded-xl atelier-input text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Plazo (años)</label>
                <input
                  type="number"
                  value={loanForm.termYears}
                  onChange={(e) => setLoanForm({ ...loanForm, termYears: e.target.value })}
                  className="w-full min-h-[46px] px-3 rounded-xl atelier-input text-sm font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Entidad / Familia</label>
              <input
                type="text"
                value={loanForm.bank}
                onChange={(e) => setLoanForm({ ...loanForm, bank: e.target.value })}
                placeholder="Sabadell, Padres..."
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Inicio</label>
              <input
                type="month"
                value={loanForm.startDate}
                onChange={(e) => setLoanForm({ ...loanForm, startDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setFormModalOpen(false)} className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm">
              Cancelar
            </button>
            <button type="submit" className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press">
              Guardar Préstamo
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
