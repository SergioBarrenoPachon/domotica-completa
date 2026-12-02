import React, { useState, useEffect } from 'react';
import { ArrowDown, Check } from 'lucide-react';
import Modal from '../Modal';
import { notify } from '../feedback/feedback';
import { formatMoney, parseEuro } from '../../utils/format';

export default function TransferModal({
  isOpen,
  onClose,
  accounts = [],
  onTransferSuccess
}) {
  const [fromAccountId, setFromAccountId] = useState(accounts[0]?.id || 'acc-sabadell');
  const [toAccountId, setToAccountId] = useState(accounts[1]?.id || 'acc-revolut');
  const [amount, setAmount] = useState('');
  const [concept, setConcept] = useState('Traspaso de fondos');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen && accounts.length >= 2) {
      setFromAccountId((prev) => (accounts.some((a) => a.id === prev) ? prev : accounts[0].id));
      setToAccountId((prev) => (accounts.some((a) => a.id === prev) ? prev : accounts[1].id));
    }
  }, [isOpen, accounts]);

  const handleSwap = () => {
    setFromAccountId(toAccountId);
    setToAccountId(fromAccountId);
  };

  const applyShortcut = (fromId, toId, presetConcept) => {
    if (accounts.some((a) => a.id === fromId)) setFromAccountId(fromId);
    if (accounts.some((a) => a.id === toId)) setToAccountId(toId);
    if (presetConcept) setConcept(presetConcept);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanAmount = parseEuro(amount, NaN);
    if (Number.isNaN(cleanAmount) || cleanAmount <= 0) {
      notify.error('Introduce un importe válido mayor que 0');
      return;
    }
    if (fromAccountId === toAccountId) {
      notify.error('La cuenta de origen y destino deben ser distintas');
      return;
    }

    try {
      setIsSubmitting(true);
      if (onTransferSuccess) {
        await onTransferSuccess({
          fromAccountId,
          toAccountId,
          amount: cleanAmount,
          concept: concept.trim() || 'Traspaso de fondos'
        });
      }
      notify.success(`Traspaso de ${formatMoney(cleanAmount)}€ completado`);
      setAmount('');
      onClose();
    } catch (err) {
      notify.error('Error: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Traspaso entre Cuentas"
      subtitle="Actualiza el saldo en tiempo real entre tus bancos"
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => applyShortcut('acc-santander', 'acc-santander-prepago', 'Recarga Tarjeta Prepago')}
            className="min-h-[36px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-[11px] font-semibold text-ink-secondary touch-press"
          >
            Santander → Prepago
          </button>
          <button
            type="button"
            onClick={() => applyShortcut('acc-sabadell', 'acc-santander', 'Traspaso a Santander Sergio')}
            className="min-h-[36px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-[11px] font-semibold text-ink-secondary touch-press"
          >
            Sabadell → Santander
          </button>
          <button
            type="button"
            onClick={() => applyShortcut('acc-sabadell', 'acc-bankinter-irene', 'Traspaso a Bankinter Irene')}
            className="min-h-[36px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-[11px] font-semibold text-ink-secondary touch-press"
          >
            Sabadell → Bankinter Irene
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
            Cuenta de Origen
          </label>
          <select
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl atelier-input text-sm font-semibold"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} — {formatMoney(acc.balance)}€
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-center -my-1">
          <button
            type="button"
            onClick={handleSwap}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-plate border border-line text-ink flex items-center justify-center touch-press"
            title="Invertir origen y destino"
            aria-label="Invertir cuentas"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
            Cuenta de Destino
          </label>
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl atelier-input text-sm font-semibold"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} — {formatMoney(acc.balance)}€
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
            Importe (€)
          </label>
          <div className="relative">
            <input
              type="number"
              step="0.01"
              required
              placeholder="0,00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-[54px] px-4 pr-10 rounded-xl atelier-input text-2xl font-bold font-mono tabular"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xl text-ink-muted">€</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[50, 100, 200, 500, 1000].map((val) => (
              <button
                type="button"
                key={val}
                onClick={() => setAmount(String(val))}
                className="min-h-[38px] px-3 rounded-lg bg-recessed hover:bg-plate border border-line text-ink font-mono text-xs font-bold touch-press"
              >
                {val}€
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block">
            Concepto
          </label>
          <input
            type="text"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="Ej: Aportación mensual gastos"
            className="w-full min-h-[46px] px-3.5 py-2 rounded-xl atelier-input text-sm"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 sm:flex-initial min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm flex items-center justify-center gap-2 touch-press disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{isSubmitting ? 'Procesando...' : 'Confirmar traspaso'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
