import React, { useState } from 'react';
import {
  Landmark,
  CreditCard,
  ShieldCheck,
  Wallet,
  Utensils,
  ArrowRightLeft,
  Edit2,
  Settings2,
  Plus,
  Check,
  X,
  Layers
} from 'lucide-react';
import { notify } from '../feedback/feedback';
import { formatMoney, parseEuro } from '../../utils/format';

export default function BankCardsCarousel({
  accounts = [],
  selectedAccountId = null,
  onSelectAccount,
  onOpenTransfer,
  onUpdateAccountBalance,
  onOpenAccountEditor
}) {
  const [editingAccountId, setEditingAccountId] = useState(null);
  const [newBalanceInput, setNewBalanceInput] = useState('');

  const handleStartEdit = (acc, e) => {
    e.stopPropagation();
    setEditingAccountId(acc.id);
    setNewBalanceInput(String(acc.balance ?? 0));
  };

  const handleSaveBalance = async (accId, e) => {
    e.stopPropagation();
    const cleanNum = parseEuro(newBalanceInput, NaN);
    if (Number.isNaN(cleanNum)) {
      notify.error('Introduce un saldo numérico válido');
      return;
    }
    try {
      if (onUpdateAccountBalance) {
        await onUpdateAccountBalance(accId, cleanNum);
      }
      setEditingAccountId(null);
      notify.success('Saldo actualizado');
    } catch (err) {
      notify.error('Error actualizando saldo: ' + err.message);
    }
  };

  const handleCancelEdit = (e) => {
    e.stopPropagation();
    setEditingAccountId(null);
  };

  const getAccountIcon = (iconName) => {
    switch (iconName) {
      case 'Landmark': return <Landmark className="w-4 h-4" />;
      case 'ShieldCheck': return <ShieldCheck className="w-4 h-4" />;
      case 'Wallet': return <Wallet className="w-4 h-4" />;
      case 'Utensils': return <Utensils className="w-4 h-4" />;
      default: return <CreditCard className="w-4 h-4" />;
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted block">
            Cuentas y Tarjetas ({accounts.length})
          </span>
          <p className="text-xs text-ink-secondary">
            Toca una cuenta para ver sus movimientos y tarjetas, o ajusta su saldo real en 1 toque.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedAccountId && (
            <button
              type="button"
              onClick={() => onSelectAccount(null)}
              className="min-h-[42px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
            >
              <Layers className="w-3.5 h-3.5 text-ochre" />
              <span>Todas las cuentas</span>
            </button>
          )}

          {onOpenTransfer && (
            <button
              type="button"
              onClick={onOpenTransfer}
              className="min-h-[42px] px-4 rounded-xl bg-plate hover:bg-elevated border border-line-strong text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-cobalt" />
              <span>Traspaso</span>
            </button>
          )}

          {onOpenAccountEditor && (
            <button
              type="button"
              onClick={() => onOpenAccountEditor(null)}
              className="min-h-[42px] px-3.5 rounded-xl bg-ink text-plate hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 touch-press"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva cuenta</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {accounts.map((acc) => {
          const isSelected = selectedAccountId === acc.id;
          const isEditing = editingAccountId === acc.id;
          const cardBreakdown = Array.isArray(acc.cardBreakdown) ? acc.cardBreakdown : [];

          return (
            <div
              key={acc.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectAccount(isSelected ? null : acc.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectAccount(isSelected ? null : acc.id);
                }
              }}
              className={`relative cursor-pointer rounded-[22px] p-5 border transition-all flex flex-col justify-between gap-3.5 touch-press ${
                isSelected
                  ? 'bg-ink text-plate border-ink shadow-elevated'
                  : 'atelier-plate text-ink hover:border-line-strong'
              }`}
            >
              {/* Banda cromática arquitectónica superior (3px) */}
              <span
                className="absolute top-0 inset-x-5 h-[3px] rounded-b-full"
                style={{ backgroundColor: acc.color || 'var(--accent-cobalt)' }}
                aria-hidden="true"
              />

              {/* Cabecera cuenta */}
              <div className="flex items-start justify-between gap-2 pt-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border flex-shrink-0 ${
                      isSelected
                        ? 'bg-plate/15 border-plate/20 text-plate'
                        : 'bg-recessed border-line text-ink-secondary'
                    }`}
                  >
                    {getAccountIcon(acc.icon)}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm sm:text-[15px] font-bold leading-snug break-words">{acc.name}</h4>
                    <p className={`font-mono text-[10.5px] leading-snug break-all mt-0.5 ${isSelected ? 'opacity-75' : 'text-ink-muted'}`}>
                      {[acc.owner, acc.iban].filter(Boolean).join(' · ') || acc.bank}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  {isSelected ? (
                    <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-signal text-[#FAF8F3] font-bold">
                      Filtro
                    </span>
                  ) : (
                    acc.tag && (
                      <span className="hidden sm:inline-block font-mono text-[10px] px-2 py-0.5 rounded-md bg-recessed text-ink-muted border border-line">
                        {acc.tag}
                      </span>
                    )
                  )}

                  {onOpenAccountEditor && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenAccountEditor(acc);
                      }}
                      className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'text-plate/80 hover:bg-plate/15'
                          : 'text-ink-muted hover:text-ink hover:bg-recessed'
                      }`}
                      title={`Configurar ${acc.name} y sus tarjetas`}
                      aria-label={`Configurar ${acc.name}`}
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Saldo real + edición táctil */}
              <div className={`pt-3 border-t ${isSelected ? 'border-plate/15' : 'border-line'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${isSelected ? 'opacity-70' : 'text-ink-muted'}`}>
                    Saldo real
                  </span>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={(e) => handleStartEdit(acc, e)}
                      className={`min-w-[38px] min-h-[38px] -my-1.5 rounded-lg flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'text-plate/80 hover:bg-plate/15'
                          : 'text-ink-muted hover:text-ink hover:bg-recessed'
                      }`}
                      title="Ajustar saldo real"
                      aria-label={`Editar saldo de ${acc.name}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <div className="flex items-center gap-1.5 mt-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="number"
                      step="0.01"
                      value={newBalanceInput}
                      onChange={(e) => setNewBalanceInput(e.target.value)}
                      className="w-full min-h-[44px] px-3 text-base font-bold font-mono rounded-xl bg-elevated text-ink border border-signal focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={(e) => handleSaveBalance(acc.id, e)}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-moss text-[#FAF8F3] flex items-center justify-center touch-press"
                      aria-label="Guardar saldo"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-signal text-[#FAF8F3] flex items-center justify-center touch-press"
                      aria-label="Cancelar edición"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-baseline justify-between gap-2 mt-1 flex-wrap">
                    <span className="font-mono text-[clamp(1.25rem,5vw,1.625rem)] font-bold tabular whitespace-nowrap tracking-tight">
                      {formatMoney(acc.balance)}€
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[11px] font-bold tabular">
                      {acc.monthPendingIncome > 0 && (
                        <span className={`${isSelected ? 'text-plate/90' : 'text-moss'} whitespace-nowrap`} title="Ingresos pendientes en esta cuenta">
                          +{formatMoney(acc.monthPendingIncome)}€
                        </span>
                      )}
                      {acc.monthPendingExpenses > 0 && (
                        <span className="text-ochre whitespace-nowrap" title="Recibos pendientes en esta cuenta">
                          -{formatMoney(acc.monthPendingExpenses)}€
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {acc.projectedBalance !== undefined && (
                  <div className={`mt-2 flex items-center justify-between text-[11px] ${isSelected ? 'opacity-80' : 'text-ink-muted'}`}>
                    <span>Fin de mes estimado</span>
                    <span className={`font-mono font-bold tabular ${acc.projectedBalance >= 0 ? (isSelected ? 'text-plate' : 'text-moss') : 'text-signal'}`}>
                      {formatMoney(acc.projectedBalance)}€
                    </span>
                  </div>
                )}

                {Array.isArray(acc.cards) && acc.cards.length > 0 && (
                  <div className={`mt-3 pt-2.5 border-t flex items-center gap-1.5 flex-wrap ${isSelected ? 'border-plate/15' : 'border-line'}`}>
                    {acc.cards.map((card) => {
                      const stats = cardBreakdown.find((b) => b.cardId === card.id);
                      const hasSpecialLast4 = card.last4 === 'UpOne' || card.last4 === 'Monedero';
                      return (
                        <span
                          key={card.id || card.last4}
                          className={`font-mono text-[10px] px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                            isSelected
                              ? 'bg-plate/10 border-plate/20 text-plate'
                              : 'bg-recessed border-line text-ink-secondary'
                          }`}
                        >
                          <span>
                            {card.owner ? `${card.owner} ` : `${card.name} `}
                            {!hasSpecialLast4 && card.last4 ? `··${card.last4}` : ''}
                          </span>
                          {stats && stats.spent > 0 && (
                            <strong className={isSelected ? 'text-plate' : 'text-signal'}>
                              -{formatMoney(stats.spent)}€
                            </strong>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
