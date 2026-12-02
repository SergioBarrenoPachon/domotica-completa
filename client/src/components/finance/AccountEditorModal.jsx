import React, { useState, useEffect } from 'react';
import {
  Landmark,
  CreditCard,
  ShieldCheck,
  Wallet,
  Utensils,
  Plus,
  Trash2,
  Check,
  Star
} from 'lucide-react';
import Modal from '../Modal';
import { notify, confirmDialog } from '../feedback/feedback';
import { formatMoney, parseEuro } from '../../utils/format';

const ACCOUNT_COLORS = [
  '#0084C9', // Sabadell azul
  '#EC0000', // Santander rojo
  '#EA580C', // Prepago / Bankinter naranja
  '#1B6B4B', // UpOne / Ahorro verde musgo
  '#D97706', // Ocre
  '#1D4ED8', // Cobalto
  '#7C3AED'  // Ciruela
];

const ACCOUNT_ICONS = [
  { id: 'Landmark', label: 'Banco', Icon: Landmark },
  { id: 'CreditCard', label: 'Tarjeta', Icon: CreditCard },
  { id: 'Utensils', label: 'Cheque Comida', Icon: Utensils },
  { id: 'Wallet', label: 'Monedero', Icon: Wallet },
  { id: 'ShieldCheck', label: 'Ahorro', Icon: ShieldCheck }
];

const QUICK_DELTAS = [-100, -50, -10, 10, 50, 100];

export default function AccountEditorModal({
  isOpen,
  onClose,
  account = null,
  accounts = [],
  onSaveAccount,
  onDeleteAccount
}) {
  const isEditing = Boolean(account?.id);

  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [owner, setOwner] = useState('');
  const [type, setType] = useState('corriente');
  const [tag, setTag] = useState('');
  const [iban, setIban] = useState('');
  const [balance, setBalance] = useState('0');
  const [parentAccountId, setParentAccountId] = useState('');
  const [color, setColor] = useState('#0084C9');
  const [icon, setIcon] = useState('Landmark');
  const [isDefault, setIsDefault] = useState(false);
  const [notes, setNotes] = useState('');
  const [cards, setCards] = useState([]);

  // Mini formulario para añadir tarjeta dentro de la cuenta
  const [newCardName, setNewCardName] = useState('');
  const [newCardLast4, setNewCardLast4] = useState('');
  const [newCardOwner, setNewCardOwner] = useState('');
  const [newCardApplePay, setNewCardApplePay] = useState(true);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (account) {
      setName(account.name || '');
      setBank(account.bank || '');
      setOwner(account.owner || '');
      setType(account.type || 'corriente');
      setTag(account.tag || '');
      setIban(account.iban || '');
      setBalance(String(account.balance ?? 0));
      setParentAccountId(account.parentAccountId || '');
      setColor(account.color || '#0084C9');
      setIcon(account.icon || 'Landmark');
      setIsDefault(Boolean(account.isDefault));
      setNotes(account.notes || '');
      setCards(Array.isArray(account.cards) ? account.cards.map((c) => ({ ...c })) : []);
    } else {
      setName('');
      setBank('');
      setOwner('');
      setType('corriente');
      setTag('');
      setIban('');
      setBalance('0');
      setParentAccountId('');
      setColor('#0084C9');
      setIcon('Landmark');
      setIsDefault(accounts.length === 0);
      setNotes('');
      setCards([]);
    }
    setNewCardName('');
    setNewCardLast4('');
    setNewCardOwner('');
    setNewCardApplePay(true);
  }, [isOpen, account, accounts.length]);

  const handleApplyDelta = (delta) => {
    const current = parseEuro(balance, 0);
    const next = Math.round((current + delta) * 100) / 100;
    setBalance(String(next));
  };

  const handleAddCard = () => {
    if (!newCardName.trim()) {
      notify.warning('Escribe un nombre para la tarjeta');
      return;
    }
    const cardObj = {
      id: `card-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      name: newCardName.trim(),
      last4: newCardLast4.trim() || '0000',
      owner: newCardOwner.trim() || owner.trim() || '',
      type: type === 'prepago' ? 'prepago' : type === 'cheque_comida' ? 'comida' : 'debito',
      isApplePay: Boolean(newCardApplePay)
    };
    setCards((prev) => [...prev, cardObj]);
    setNewCardName('');
    setNewCardLast4('');
    setNewCardOwner('');
  };

  const handleUpdateCard = (idx, field, value) => {
    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)));
  };

  const handleRemoveCard = (idx) => {
    setCards((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      notify.warning('El nombre de la cuenta es obligatorio');
      return;
    }
    const numericBalance = parseEuro(balance, NaN);
    if (Number.isNaN(numericBalance)) {
      notify.warning('Introduce un saldo válido');
      return;
    }

    try {
      setSaving(true);
      await onSaveAccount?.({
        id: account?.id,
        name: name.trim(),
        bank: bank.trim() || name.trim(),
        owner: owner.trim(),
        type,
        tag: tag.trim(),
        iban: iban.trim(),
        balance: numericBalance,
        parentAccountId: parentAccountId || null,
        color,
        icon,
        isDefault,
        notes: notes.trim(),
        cards
      });
      notify.success(isEditing ? `Cuenta «${name.trim()}» actualizada` : `Cuenta «${name.trim()}» creada`);
      onClose();
    } catch (err) {
      notify.error(err.message || 'No se pudo guardar la cuenta');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!account?.id || !onDeleteAccount) return;
    const ok = await confirmDialog({
      title: 'Eliminar cuenta',
      message: `¿Eliminar «${account.name}»? Sus movimientos pasarán a la cuenta principal.`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    try {
      setSaving(true);
      await onDeleteAccount(account.id);
      notify.info(`Cuenta «${account.name}» eliminada`);
      onClose();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar la cuenta');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Editar: ${account.name}` : 'Nueva Cuenta o Tarjeta'}
      subtitle="Ajusta saldo, titular, cuenta asociada o tarjetas vinculadas"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Saldo táctil rápido */}
        <div className="p-4 rounded-2xl bg-recessed border border-line space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold">
              Saldo disponible actual (€)
            </label>
            <span className="font-mono text-xs font-bold text-ink-secondary tabular">
              {formatMoney(parseEuro(balance, 0))}€
            </span>
          </div>

          <div className="relative">
            <input
              type="text"
              inputMode="decimal"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="w-full min-h-[52px] px-4 pr-10 rounded-xl atelier-input text-2xl font-bold font-mono tabular"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 font-mono text-lg text-ink-muted">€</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {QUICK_DELTAS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleApplyDelta(d)}
                className={`min-h-[38px] px-3 rounded-lg font-mono text-xs font-bold border touch-press ${
                  d > 0
                    ? 'bg-moss-soft text-moss border-moss/30'
                    : 'bg-signal-soft text-signal border-signal/30'
                }`}
              >
                {d > 0 ? `+${d}€` : `${d}€`}
              </button>
            ))}
          </div>
        </div>

        {/* Datos principales */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Nombre visible *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Bankinter Irene, Sabadell..."
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm font-semibold"
            />
          </div>

          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Entidad / Banco
            </label>
            <input
              type="text"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
              placeholder="Ej: Banco Santander, Bankinter..."
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Titular(es)
            </label>
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="Ej: Sergio, Irene, Irene y Sergio"
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Tipo de producto
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl atelier-input text-sm font-semibold"
            >
              <option value="corriente">Cuenta corriente</option>
              <option value="prepago">Tarjeta prepago / monedero</option>
              <option value="cheque_comida">Cheque comida (UpOne / Ticket)</option>
              <option value="ahorro">Cuenta de ahorro</option>
            </select>
          </div>

          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              IBAN o numeración
            </label>
            <input
              type="text"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
              placeholder="ES03 0081... o últimos 4 dígitos"
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-xs font-mono"
            />
          </div>

          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Etiqueta corta
            </label>
            <input
              type="text"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="Ej: Apple Pay & Compras"
              className="w-full min-h-[44px] px-3.5 rounded-xl atelier-input text-sm"
            />
          </div>
        </div>

        {(type === 'prepago' || accounts.length > 1) && (
          <div>
            <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
              Cuenta desde la que se recarga (opcional)
            </label>
            <select
              value={parentAccountId}
              onChange={(e) => setParentAccountId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl atelier-input text-sm"
            >
              <option value="">Independiente (sin cuenta nodriza)</option>
              {accounts
                .filter((a) => a.id !== account?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.balance)}€)
                  </option>
                ))}
            </select>
          </div>
        )}

        {/* Color e icono */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-bold mr-1">Color:</span>
            {ACCOUNT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform touch-press ${
                  color === c ? 'scale-110 ring-2 ring-ink ring-offset-2 ring-offset-plate' : 'opacity-80'
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {ACCOUNT_ICONS.map(({ id: iconId, label, Icon }) => (
              <button
                key={iconId}
                type="button"
                onClick={() => setIcon(iconId)}
                title={label}
                className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center touch-press ${
                  icon === iconId
                    ? 'bg-ink text-plate border-ink'
                    : 'bg-recessed text-ink-secondary border-line'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        </div>

        {/* Gestor de tarjetas asociadas a esta cuenta */}
        <div className="p-3.5 rounded-2xl bg-recessed/70 border border-line space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold">
              Tarjetas vinculadas ({cards.length})
            </span>
          </div>

          {cards.length > 0 && (
            <div className="space-y-1.5">
              {cards.map((card, idx) => (
                <div key={card.id || idx} className="grid grid-cols-12 gap-1.5 items-center bg-plate p-2 rounded-xl border border-line">
                  <input
                    type="text"
                    value={card.name || ''}
                    onChange={(e) => handleUpdateCard(idx, 'name', e.target.value)}
                    placeholder="Nombre tarjeta"
                    className="col-span-5 min-h-[36px] px-2.5 rounded-lg atelier-input text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={card.owner || ''}
                    onChange={(e) => handleUpdateCard(idx, 'owner', e.target.value)}
                    placeholder="Titular"
                    className="col-span-3 min-h-[36px] px-2 rounded-lg atelier-input text-xs"
                  />
                  <input
                    type="text"
                    value={card.last4 || ''}
                    onChange={(e) => handleUpdateCard(idx, 'last4', e.target.value)}
                    placeholder="7010"
                    className="col-span-2 min-h-[36px] px-2 rounded-lg atelier-input text-xs font-mono text-center"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveCard(idx)}
                    className="col-span-2 min-h-[36px] rounded-lg bg-signal-soft text-signal flex items-center justify-center touch-press"
                    title="Quitar tarjeta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-12 gap-1.5 items-center pt-1">
            <input
              type="text"
              value={newCardName}
              onChange={(e) => setNewCardName(e.target.value)}
              placeholder="Nueva tarjeta (ej: Débito Irene)"
              className="col-span-5 min-h-[40px] px-2.5 rounded-xl atelier-input text-xs"
            />
            <input
              type="text"
              value={newCardOwner}
              onChange={(e) => setNewCardOwner(e.target.value)}
              placeholder="Titular"
              className="col-span-3 min-h-[40px] px-2.5 rounded-xl atelier-input text-xs"
            />
            <input
              type="text"
              value={newCardLast4}
              onChange={(e) => setNewCardLast4(e.target.value)}
              placeholder="Últ.4"
              className="col-span-2 min-h-[40px] px-2 rounded-xl atelier-input text-xs font-mono text-center"
            />
            <button
              type="button"
              onClick={handleAddCard}
              className="col-span-2 min-h-[40px] rounded-xl bg-ink text-plate flex items-center justify-center touch-press"
              title="Añadir tarjeta"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent-signal)]"
          />
          <span className="text-xs font-semibold text-ink flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-ochre" />
            Usar como cuenta principal por defecto para nuevos recibos
          </span>
        </label>

        <div>
          <label className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted font-bold block mb-1">
            Notas (opcional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej: Recargar 250€/mes para gasolina y suscripciones"
            className="w-full min-h-[42px] px-3.5 rounded-xl atelier-input text-xs"
          />
        </div>

        <div className="pt-2 flex items-center justify-between gap-2.5 flex-wrap">
          {isEditing && onDeleteAccount ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="min-h-touch px-4 rounded-xl bg-signal-soft text-signal border border-signal/30 font-semibold text-xs flex items-center gap-1.5 touch-press disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm flex items-center gap-2 touch-press disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Crear cuenta'}</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
