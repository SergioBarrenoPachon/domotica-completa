import React, { useMemo, useState } from 'react';
import {
  Layers,
  Tag,
  Landmark,
  ChevronDown,
  ChevronUp,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard
} from 'lucide-react';
import { formatMoney, round2 } from '../../utils/format';

export default function FinanceBreakdownsPanel({
  items = [],
  accounts = [],
  periodLabel = '',
  onEditItem = null,
  onSelectCategory = null,
  defaultTab = 'groups'
}) {
  const [tab, setTab] = useState(defaultTab); // 'groups' | 'categories' | 'accounts'
  const [expandedKey, setExpandedKey] = useState(null);

  const accountById = useMemo(
    () => new Map((accounts || []).map((a) => [a.id, a])),
    [accounts]
  );

  // Resumen superior: Fijos vs Puntuales y Liquidado vs Pendiente
  const summaryStats = useMemo(() => {
    const expenses = items.filter((i) => i.type === 'gasto');
    const fixed = expenses.filter((i) => i.isRecurring || (i.frequency && i.frequency !== 'puntual'));
    const punctual = expenses.filter((i) => !i.isRecurring && (!i.frequency || i.frequency === 'puntual'));

    const fixedTotal = round2(fixed.reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const punctualTotal = round2(punctual.reduce((s, i) => s + (Number(i.amount) || 0), 0));

    const settledExpenses = round2(expenses.filter((i) => i.paid).reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const pendingExpenses = round2(expenses.filter((i) => !i.paid).reduce((s, i) => s + (Number(i.amount) || 0), 0));

    const incomes = items.filter((i) => i.type === 'ingreso');
    const totalIncome = round2(incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0));
    const totalExpense = round2(expenses.reduce((s, i) => s + (Number(i.amount) || 0), 0));

    return {
      fixedTotal,
      fixedCount: fixed.length,
      punctualTotal,
      punctualCount: punctual.length,
      settledExpenses,
      pendingExpenses,
      totalIncome,
      totalExpense
    };
  }, [items]);

  // Agrupación 1: Por Grupos (incluyendo Ingresos vs grupos de Gasto)
  const groupBuckets = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const isInc = item.type === 'ingreso';
      const key = isInc ? 'Ingresos y Nóminas' : (item.categoryGroup || 'Varios');
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: key,
          type: isInc ? 'ingreso' : 'gasto',
          amount: 0,
          count: 0,
          items: []
        });
      }
      const bucket = map.get(key);
      bucket.amount = round2(bucket.amount + (Number(item.amount) || 0));
      bucket.count += 1;
      bucket.items.push(item);
    });

    const totalExp = summaryStats.totalExpense || 1;
    return Array.from(map.values())
      .map((b) => ({
        ...b,
        pct: b.type === 'gasto' ? Math.round((b.amount / totalExp) * 100) : null,
        items: b.items.sort((a, c) => (Number(c.amount) || 0) - (Number(a.amount) || 0))
      }))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'ingreso' ? -1 : 1;
        return b.amount - a.amount;
      });
  }, [items, summaryStats.totalExpense]);

  // Agrupación 2: Por Categorías exactas
  const categoryBuckets = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const isInc = item.type === 'ingreso';
      const cat = item.category || 'General';
      const key = `${item.type}:${cat}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: cat,
          sublabel: isInc ? 'Ingreso' : (item.categoryGroup || 'Varios'),
          type: item.type,
          color: item.categoryColor || (isInc ? 'var(--accent-moss)' : 'var(--accent-signal)'),
          amount: 0,
          count: 0,
          items: []
        });
      }
      const bucket = map.get(key);
      bucket.amount = round2(bucket.amount + (Number(item.amount) || 0));
      bucket.count += 1;
      bucket.items.push(item);
    });

    const totalExp = summaryStats.totalExpense || 1;
    return Array.from(map.values())
      .map((b) => ({
        ...b,
        pct: b.type === 'gasto' ? Math.round((b.amount / totalExp) * 100) : null,
        items: b.items.sort((a, c) => (Number(c.amount) || 0) - (Number(a.amount) || 0))
      }))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'gasto' ? -1 : 1;
        return b.amount - a.amount;
      });
  }, [items, summaryStats.totalExpense]);

  // Agrupación 3: Por Cuentas y Tarjetas
  const accountBuckets = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const accId = item.accountId || 'acc-sabadell';
      const accObj = accountById.get(accId);
      if (!map.has(accId)) {
        map.set(accId, {
          key: accId,
          label: accObj?.name || item.bankName || 'Banco Sabadell',
          owner: accObj?.owner || '',
          color: accObj?.color || item.accountColor || 'var(--accent-cobalt)',
          income: 0,
          expense: 0,
          count: 0,
          subCards: new Map(),
          items: []
        });
      }
      const bucket = map.get(accId);
      const amt = Number(item.amount) || 0;
      if (item.type === 'ingreso') bucket.income = round2(bucket.income + amt);
      else bucket.expense = round2(bucket.expense + amt);
      bucket.count += 1;
      bucket.items.push(item);

      const cardKey = item.cardId || 'direct';
      const cardLabel = item.cardId
        ? (item.cardName || 'Tarjeta')
        : (item.type === 'ingreso' ? 'Nóminas / Abonos' : 'Recibos Domiciliados');
      if (!bucket.subCards.has(cardKey)) {
        bucket.subCards.set(cardKey, { key: cardKey, label: cardLabel, income: 0, expense: 0, count: 0 });
      }
      const sc = bucket.subCards.get(cardKey);
      if (item.type === 'ingreso') sc.income = round2(sc.income + amt);
      else sc.expense = round2(sc.expense + amt);
      sc.count += 1;
    });

    return Array.from(map.values())
      .map((b) => ({
        ...b,
        subCardsList: Array.from(b.subCards.values()).sort((a, c) => (c.expense + c.income) - (a.expense + a.income)),
        items: b.items.sort((a, c) => (Number(c.amount) || 0) - (Number(a.amount) || 0))
      }))
      .sort((a, b) => (b.expense + b.income) - (a.expense + a.income));
  }, [items, accountById]);

  const toggleExpand = (key) => {
    setExpandedKey((prev) => (prev === key ? null : key));
  };

  if (!items || items.length === 0) {
    return null;
  }

  return (
    <section className="atelier-plate rounded-[24px] p-4 sm:p-5 space-y-4">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
            Agrupados y desgloses {periodLabel ? `· ${periodLabel}` : ''}
          </span>
          <h3 className="font-editorial text-2xl text-ink leading-tight mt-0.5">
            ¿A dónde va cada euro?
          </h3>
        </div>

        {/* Selector de pestaña táctil */}
        <div className="p-1 rounded-2xl bg-recessed border border-line grid grid-cols-3 gap-1 w-full sm:w-auto">
          {[
            { id: 'groups', label: 'Grupos', Icon: Layers },
            { id: 'categories', label: 'Categorías', Icon: Tag },
            { id: 'accounts', label: 'Cuentas', Icon: Landmark }
          ].map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setExpandedKey(null);
                }}
                className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all touch-press ${
                  active ? 'bg-ink text-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tira rápida comparativa: Fijos vs Puntuales & Liquidado vs Pendiente */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-recessed/70 border border-line flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-bold block">
              Fijos vs Puntuales
            </span>
            <p className="text-xs text-ink-secondary mt-0.5">
              {summaryStats.fixedCount} recibos fijos · {summaryStats.punctualCount} tickets
            </p>
          </div>
          <div className="text-right font-mono tabular space-y-0.5">
            <p className="text-xs font-bold text-ink whitespace-nowrap">
              Fijos: -{formatMoney(summaryStats.fixedTotal)}€
            </p>
            <p className="text-xs font-bold text-ochre whitespace-nowrap">
              Puntuales: -{formatMoney(summaryStats.punctualTotal)}€
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-recessed/70 border border-line flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-bold block">
              Estado de pagos
            </span>
            <p className="text-xs text-ink-secondary mt-0.5">
              Sobre -{formatMoney(summaryStats.totalExpense)}€ de gastos
            </p>
          </div>
          <div className="text-right font-mono tabular space-y-0.5">
            <p className="text-xs font-bold text-moss whitespace-nowrap">
              Pagado: -{formatMoney(summaryStats.settledExpenses)}€
            </p>
            <p className="text-xs font-bold text-signal whitespace-nowrap">
              Pendiente: -{formatMoney(summaryStats.pendingExpenses)}€
            </p>
          </div>
        </div>
      </div>

      {/* Contenido de Agrupados (tocar para desplegar detalle movimiento a movimiento) */}
      {tab === 'accounts' ? (
        <div className="space-y-2.5">
          {accountBuckets.map((acc) => {
            const isOpen = expandedKey === acc.key;
            return (
              <div key={acc.key} className="rounded-2xl border border-line bg-elevated/55 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleExpand(acc.key)}
                  className="w-full p-3.5 sm:p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-recessed/40 transition-colors touch-press"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full flex-shrink-0 mt-1"
                      style={{ backgroundColor: acc.color }}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink leading-snug break-words">
                        {acc.label}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted mt-0.5">
                        {acc.owner ? `${acc.owner} · ` : ''}{acc.count} movimientos
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 flex-wrap">
                    <div className="flex items-center gap-3 font-mono text-xs sm:text-sm font-bold tabular">
                      {acc.income > 0 && (
                        <span className="text-moss whitespace-nowrap">+{formatMoney(acc.income)}€</span>
                      )}
                      {acc.expense > 0 && (
                        <span className="text-signal whitespace-nowrap">-{formatMoney(acc.expense)}€</span>
                      )}
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-recessed border border-line flex items-center justify-center text-ink-secondary flex-shrink-0">
                      {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </div>
                </button>

                {/* Sub-desglose siempre legible por tarjeta/medio */}
                {acc.subCardsList.length > 0 && (
                  <div className="px-3.5 sm:px-4 pb-3 flex items-center gap-1.5 flex-wrap">
                    {acc.subCardsList.map((sc) => (
                      <span
                        key={sc.key}
                        className="font-mono text-[10.5px] px-2.5 py-1 rounded-lg bg-plate border border-line text-ink-secondary flex items-center gap-1.5"
                      >
                        <CreditCard className="w-3 h-3 text-ink-muted flex-shrink-0" />
                        <span>{sc.label}:</span>
                        {sc.income > 0 && <strong className="text-moss whitespace-nowrap">+{formatMoney(sc.income)}€</strong>}
                        {sc.expense > 0 && <strong className="text-signal whitespace-nowrap">-{formatMoney(sc.expense)}€</strong>}
                      </span>
                    ))}
                  </div>
                )}

                {isOpen && (
                  <BreakdownItemsList items={acc.items} onEditItem={onEditItem} />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {(tab === 'groups' ? groupBuckets : categoryBuckets).map((bucket) => {
            const isOpen = expandedKey === bucket.key;
            const isInc = bucket.type === 'ingreso';
            return (
              <div
                key={bucket.key}
                className={`rounded-2xl border border-line bg-elevated/55 overflow-hidden ${
                  isOpen ? 'md:col-span-2' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(bucket.key)}
                  className="w-full p-3.5 sm:p-4 text-left space-y-2 hover:bg-recessed/40 transition-colors touch-press"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink leading-snug break-words">
                        {bucket.label}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted mt-0.5">
                        {bucket.sublabel ? `${bucket.sublabel} · ` : ''}
                        {bucket.count} {bucket.count === 1 ? 'movimiento' : 'movimientos'}
                        {bucket.pct !== null ? ` · ${bucket.pct}% del gasto` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className={`font-mono text-sm sm:text-base font-bold tabular whitespace-nowrap ${
                          isInc ? 'text-moss' : 'text-signal'
                        }`}
                      >
                        {isInc ? '+' : '-'}{formatMoney(bucket.amount)}€
                      </span>
                      <span className="w-7 h-7 rounded-lg bg-recessed border border-line flex items-center justify-center text-ink-secondary">
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </div>
                  </div>

                  {bucket.pct !== null && (
                    <div className="h-1.5 rounded-full bg-recessed overflow-hidden">
                      <div
                        className="h-full rounded-full bg-signal"
                        style={{ width: `${Math.max(4, Math.min(100, bucket.pct))}%` }}
                      />
                    </div>
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-line">
                    {tab === 'categories' && onSelectCategory && !isInc && (
                      <div className="px-3.5 py-2 bg-recessed/50 flex justify-end border-b border-line">
                        <button
                          type="button"
                          onClick={() => onSelectCategory(bucket.label)}
                          className="text-xs font-semibold text-cobalt hover:underline"
                        >
                          Filtrar agenda por {bucket.label} →
                        </button>
                      </div>
                    )}
                    <BreakdownItemsList items={bucket.items} onEditItem={onEditItem} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function BreakdownItemsList({ items = [], onEditItem }) {
  return (
    <div className="divide-y divide-line border-t border-line bg-plate/65 max-h-80 overflow-y-auto no-scrollbar">
      {items.map((item, idx) => {
        const isInc = item.type === 'ingreso';
        return (
          <button
            key={`${item.id}-${item.date || item.dayOfMonth}-${idx}`}
            type="button"
            onClick={() => onEditItem?.(item)}
            className="w-full px-3.5 sm:px-4 py-3 text-left hover:bg-recessed/50 transition-colors flex flex-col gap-1"
          >
            <div className="flex items-start justify-between gap-2.5 w-full">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                {isInc ? (
                  <ArrowDownLeft className="w-4 h-4 text-moss flex-shrink-0 mt-0.5" />
                ) : (
                  <ArrowUpRight className="w-4 h-4 text-signal flex-shrink-0 mt-0.5" />
                )}
                <span className="text-xs sm:text-sm font-semibold text-ink leading-snug break-words">
                  {item.title}
                </span>
              </div>
              <span
                className={`font-mono text-xs sm:text-sm font-bold tabular whitespace-nowrap flex-shrink-0 ${
                  isInc ? 'text-moss' : 'text-signal'
                }`}
              >
                {isInc ? '+' : '-'}{formatMoney(item.amount)}€
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap pl-6 font-mono text-[10.5px] text-ink-muted">
              <span>{item.date || `Día ${item.dayOfMonth}`}</span>
              <span>·</span>
              <span>{item.cardName || item.bankName || 'Banco Sabadell'}</span>
              <span>·</span>
              {item.paid ? (
                <span className="inline-flex items-center gap-1 font-bold text-moss">
                  <CheckCircle2 className="w-3 h-3" />
                  {isInc ? 'Cobrado' : 'Pagado'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-ochre">
                  <Clock className="w-3 h-3" />
                  Pendiente
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
