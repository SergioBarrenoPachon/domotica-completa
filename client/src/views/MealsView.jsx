import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Minus,
  Trash2,
  Check,
  RefreshCw,
  Refrigerator,
  Snowflake,
  Package,
  ShoppingCart,
  CalendarDays,
  CheckCircle2,
  Edit3,
  Clock,
  Search,
  ShoppingBag
} from 'lucide-react';
import { motion } from 'framer-motion';
import Modal from '../components/Modal';
import { notify, confirmDialog } from '../components/feedback/feedback';

const DAY_IDS_BY_JS_DAY = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

function MealsView({ api, onRefreshDashboard, refreshKey }) {
  const [activeTab, setActiveTab] = useState('planner'); // 'planner' | 'pantry' | 'shopping'
  const [loading, setLoading] = useState(true);

  const [mealDays, setMealDays] = useState([]);
  const [pantryItems, setPantryItems] = useState([]);
  const [shoppingItems, setShoppingItems] = useState([]);
  const [recipes, setRecipes] = useState([]);

  // Filtros despensa
  const [pantryZone, setPantryZone] = useState('all');
  const [pantrySearch, setPantrySearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Añadido rápido en 1 línea para lista de compra (sin modal)
  const [quickShopName, setQuickShopName] = useState('');
  const [quickShopQty, setQuickShopQty] = useState('1 ud');

  // Modales
  const [editDayModal, setEditDayModal] = useState(null);
  const [recipeTargetSlot, setRecipeTargetSlot] = useState('lunch');
  const [newPantryModal, setNewPantryModal] = useState(false);
  const [newShoppingModal, setNewShoppingModal] = useState(false);

  const [pantryForm, setPantryForm] = useState({
    name: '',
    zone: 'nevera',
    quantity: 1,
    unit: 'ud',
    minQuantity: 1,
    category: 'Lácteos'
  });

  const [shoppingForm, setShoppingForm] = useState({
    name: '',
    category: 'Frescos',
    quantity: '1 ud',
    notes: ''
  });

  const todayId = DAY_IDS_BY_JS_DAY[new Date().getDay()];

  const loadAllData = useCallback(async () => {
    try {
      setLoading(true);
      const [mealsData, pantryData, shoppingData] = await Promise.all([
        api.getMeals(),
        api.getPantry(),
        api.getShoppingList()
      ]);
      setMealDays(mealsData.days || []);
      setRecipes(mealsData.recipes || []);
      setPantryItems(pantryData || []);
      setShoppingItems(shoppingData || []);
    } catch (err) {
      notify.error(err.message || 'Error cargando datos de cocina');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData, refreshKey]);

  // 1. MENÚ SEMANAL
  const handleSuggestMenu = async () => {
    try {
      const suggested = await api.suggestMenu();
      setMealDays(suggested);
      notify.success('Menú semanal renovado');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error sugiriendo menú');
    }
  };

  const handleSaveDayEdit = async (e) => {
    e.preventDefault();
    if (!editDayModal) return;
    try {
      const updated = await api.updateDayMeal(editDayModal.id, {
        breakfast: editDayModal.breakfast,
        lunch: editDayModal.lunch,
        dinner: editDayModal.dinner
      });
      setMealDays((prev) => prev.map((d) => (d.id === editDayModal.id ? updated : d)));
      setEditDayModal(null);
      notify.success(`Menú del ${editDayModal.label} guardado`);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error guardando menú');
    }
  };

  // 2. DESPENSA
  const handleAdjustQuantity = async (id, delta) => {
    setPantryItems((prev) =>
      prev.map((p) => (p.id === id ? { ...p, quantity: Math.max(0, (p.quantity || 0) + delta) } : p))
    );
    try {
      const updated = await api.adjustPantryQty(id, delta);
      setPantryItems((prev) => prev.map((p) => (p.id === id ? updated : p)));
      onRefreshDashboard?.();
    } catch (err) {
      notify.error('No se pudo ajustar la cantidad');
      loadAllData();
    }
  };

  const handleCreatePantryItem = async (e) => {
    e.preventDefault();
    if (!pantryForm.name.trim()) return;
    try {
      const newItem = await api.addPantryItem(pantryForm);
      setPantryItems((prev) => [...prev, newItem]);
      setNewPantryModal(false);
      setPantryForm({ name: '', zone: 'nevera', quantity: 1, unit: 'ud', minQuantity: 1, category: 'Lácteos' });
      notify.success('Producto añadido a la despensa');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error añadiendo producto');
    }
  };

  const handleDeletePantryItem = async (item) => {
    const ok = await confirmDialog({
      title: 'Eliminar producto',
      message: `¿Quitar «${item.name}» del inventario de despensa?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deletePantryItem(item.id);
      setPantryItems((prev) => prev.filter((p) => p.id !== item.id));
      notify.info(`«${item.name}» eliminado`);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar');
    }
  };

  const handleSendPantryToShopping = async (item) => {
    try {
      const created = await api.addShoppingItem({
        name: item.name,
        category: item.category || 'Despensa',
        quantity: `${Math.max(1, (item.minQuantity || 1) - (item.quantity || 0))} ${item.unit}`,
        notes: `Reposición (${item.zone})`
      });
      setShoppingItems((prev) => [...prev, created]);
      notify.success(`«${item.name}» añadido a la compra`);
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error al añadir a la lista');
    }
  };

  // 3. LISTA DE COMPRA
  const handleQuickAddShopping = async (e) => {
    e.preventDefault();
    if (!quickShopName.trim()) return;
    try {
      const created = await api.addShoppingItem({
        name: quickShopName.trim(),
        quantity: quickShopQty.trim() || '1 ud',
        category: 'General'
      });
      setShoppingItems((prev) => [created, ...prev]);
      setQuickShopName('');
      setQuickShopQty('1 ud');
      notify.success('Añadido a la lista');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error añadiendo producto');
    }
  };

  const handleToggleShopping = async (item) => {
    const nextChecked = !item.checked;
    setShoppingItems((prev) => prev.map((s) => (s.id === item.id ? { ...s, checked: nextChecked } : s)));
    try {
      const updated = await api.toggleShoppingItem(item.id, nextChecked);
      setShoppingItems((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      onRefreshDashboard?.();
    } catch (err) {
      notify.error('No se pudo actualizar el producto');
      loadAllData();
    }
  };

  const handleSyncShopping = async () => {
    try {
      const res = await api.syncShoppingList();
      setShoppingItems(res.data || []);
      notify.success(res.message || 'Lista sincronizada con el menú y la despensa');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error sincronizando lista');
    }
  };

  const handleClearCompleted = async () => {
    try {
      const remaining = await api.clearCompletedShopping();
      setShoppingItems(remaining);
      notify.info('Productos comprados eliminados');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error limpiando lista');
    }
  };

  const handleCreateShoppingItem = async (e) => {
    e.preventDefault();
    if (!shoppingForm.name.trim()) return;
    try {
      const newItem = await api.addShoppingItem(shoppingForm);
      setShoppingItems((prev) => [newItem, ...prev]);
      setNewShoppingModal(false);
      setShoppingForm({ name: '', category: 'Frescos', quantity: '1 ud', notes: '' });
      notify.success('Producto añadido a la lista');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error añadiendo producto');
    }
  };

  const handleDeleteShoppingItem = async (id) => {
    try {
      await api.deleteShoppingItem(id);
      setShoppingItems((prev) => prev.filter((s) => s.id !== id));
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar');
    }
  };

  const lowStockCount = useMemo(
    () => pantryItems.filter((p) => p.quantity <= (p.minQuantity || 0)).length,
    [pantryItems]
  );

  const filteredPantry = useMemo(() => {
    return pantryItems.filter((item) => {
      const matchesZone = pantryZone === 'all' || item.zone === pantryZone;
      const q = pantrySearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q);
      const matchesLow = !onlyLowStock || item.quantity <= (item.minQuantity || 0);
      return matchesZone && matchesSearch && matchesLow;
    });
  }, [pantryItems, pantryZone, pantrySearch, onlyLowStock]);

  // Ordenar compra: pendientes primero, tachados al final
  const sortedShopping = useMemo(() => {
    const pending = shoppingItems.filter((s) => !s.checked);
    const done = shoppingItems.filter((s) => s.checked);
    return { pending, done };
  }, [shoppingItems]);

  return (
    <div className="space-y-5">
      {/* Cabecera + Selector de 3 sub-módulos */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-muted">
            Módulo 02 · Planificación y Stock
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight mt-0.5">
            Cocina y Despensa
          </h2>
        </div>

        <div className="p-1 rounded-2xl bg-recessed border border-line flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'planner', label: 'Menú Semanal', icon: CalendarDays },
            { id: 'pantry', label: 'Despensa', icon: Refrigerator, badge: lowStockCount, badgeTone: 'ochre' },
            { id: 'shopping', label: 'Compra', icon: ShoppingCart, badge: sortedShopping.pending.length, badgeTone: 'moss' }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-shrink-0 transition-all touch-press ${
                  active
                    ? 'bg-plate text-ink border border-line-strong shadow-plate'
                    : 'text-ink-muted hover:text-ink border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-moss' : ''}`} />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span
                    className={`font-mono text-[10.5px] px-1.5 py-0.5 rounded-md font-bold tabular ${
                      tab.badgeTone === 'ochre' ? 'bg-ochre-soft text-ochre' : 'bg-moss-soft text-moss'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: MENÚ SEMANAL */}
      {activeTab === 'planner' && (
        <div className="space-y-4">
          <div className="atelier-plate p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-ink-secondary">
              Toca cualquier día para editar desayuno, comida o cena.
            </p>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleSuggestMenu}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press"
              >
                <Sparkles className="w-4 h-4 text-ochre" />
                <span>Sugerir Menú</span>
              </button>
              <button
                type="button"
                onClick={handleSyncShopping}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Sincronizar Compra</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {mealDays.map((day) => {
              const isToday = day.id === todayId;
              return (
                <div
                  key={day.id}
                  className={`atelier-plate p-5 rounded-[22px] flex flex-col justify-between gap-3 transition-all ${
                    isToday ? 'border-signal ring-1 ring-signal/35' : ''
                  }`}
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-line">
                    <div className="flex items-center gap-2">
                      <h3 className="font-editorial text-2xl text-ink capitalize leading-none">{day.label}</h3>
                      {isToday && (
                        <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-signal text-[#FAF8F3] font-bold">
                          Hoy
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditDayModal(day)}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                      aria-label={`Editar ${day.label}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {[
                      { key: 'breakfast', label: 'Desayuno', val: day.breakfast, tone: 'text-ochre' },
                      { key: 'lunch', label: 'Comida', val: day.lunch, tone: 'text-moss', main: true },
                      { key: 'dinner', label: 'Cena', val: day.dinner, tone: 'text-cobalt' }
                    ].map((slot) => (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() => {
                          setRecipeTargetSlot(slot.key === 'dinner' ? 'dinner' : 'lunch');
                          setEditDayModal(day);
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-colors touch-press ${
                          slot.main
                            ? 'bg-moss-soft border-moss/25 hover:border-moss/50'
                            : 'bg-recessed/55 border-line hover:border-line-strong'
                        }`}
                      >
                        <span className={`font-mono text-[10px] uppercase tracking-[0.12em] font-bold block ${slot.tone}`}>
                          {slot.label}
                        </span>
                        <p className={`text-xs sm:text-sm mt-0.5 line-clamp-2 ${slot.main ? 'font-bold text-ink' : 'text-ink-secondary'}`}>
                          {slot.val || 'Sin asignar'}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: DESPENSA & STOCK */}
      {activeTab === 'pantry' && (
        <div className="space-y-4">
          <div className="atelier-plate p-4 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="relative flex-1 lg:max-w-xs">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar producto..."
                value={pantrySearch}
                onChange={(e) => setPantrySearch(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl atelier-input text-sm"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'Todos', icon: Package },
                { id: 'nevera', label: 'Nevera', icon: Refrigerator },
                { id: 'congelador', label: 'Congelador', icon: Snowflake },
                { id: 'despensa', label: 'Despensa', icon: Package }
              ].map((z) => {
                const active = pantryZone === z.id;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setPantryZone(z.id)}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 flex-shrink-0 border touch-press ${
                      active
                        ? 'bg-ink text-plate border-ink'
                        : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                    }`}
                  >
                    <z.icon className="w-3.5 h-3.5" />
                    <span>{z.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setOnlyLowStock((prev) => !prev)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex-shrink-0 border touch-press ${
                  onlyLowStock
                    ? 'bg-ochre text-[#FAF8F3] border-ochre'
                    : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                }`}
              >
                Stock bajo ({lowStockCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setNewPantryModal(true)}
              className="min-h-[44px] px-4 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press flex-shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Añadir</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPantry.map((item) => {
              const isOut = item.quantity === 0;
              const isLow = item.quantity <= (item.minQuantity || 0);

              return (
                <motion.div
                  key={item.id}
                  layout
                  className={`atelier-plate p-4 sm:p-5 rounded-[22px] flex flex-col justify-between gap-3 ${
                    isOut ? 'border-signal/50' : isLow ? 'border-ochre/45' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
                          {item.zone} · {item.category}
                        </span>
                        <h4 className="text-base font-bold text-ink truncate mt-0.5">{item.name}</h4>
                      </div>
                      {isOut ? (
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-signal-soft text-signal flex-shrink-0">
                          Agotado
                        </span>
                      ) : isLow ? (
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-ochre-soft text-ochre flex-shrink-0">
                          Bajo
                        </span>
                      ) : null}
                    </div>

                    {item.expiration && (
                      <p className="font-mono text-[11px] text-ink-muted mt-1.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Cad: {item.expiration}
                      </p>
                    )}
                  </div>

                  {/* Controles táctiles grandes (+ / - de 48×48px) */}
                  <div className="pt-3 border-t border-line space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleAdjustQuantity(item.id, -1)}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-recessed hover:bg-signal-soft hover:text-signal border border-line text-ink flex items-center justify-center touch-press hardware-key"
                        aria-label={`Restar 1 a ${item.name}`}
                      >
                        <Minus className="w-4 h-4" />
                      </button>

                      <div className="text-center min-w-[60px]">
                        <span className="font-mono text-2xl font-bold text-ink tabular block leading-none">
                          {item.quantity}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-muted">{item.unit}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAdjustQuantity(item.id, 1)}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-recessed hover:bg-moss-soft hover:text-moss border border-line text-ink flex items-center justify-center touch-press hardware-key"
                        aria-label={`Sumar 1 a ${item.name}`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {isLow ? (
                        <button
                          type="button"
                          onClick={() => handleSendPantryToShopping(item)}
                          className="flex-1 min-h-[40px] px-3 rounded-xl bg-moss-soft text-moss border border-moss/30 text-xs font-semibold flex items-center justify-center gap-1.5 touch-press"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>A la compra</span>
                        </button>
                      ) : (
                        <span className="font-mono text-[10.5px] text-ink-muted">Mín: {item.minQuantity}</span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePantryItem(item)}
                        className="min-w-[40px] min-h-[40px] rounded-xl text-ink-muted hover:text-signal hover:bg-signal-soft flex items-center justify-center touch-press"
                        aria-label={`Eliminar ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: LISTA DE LA COMPRA (MODO SUPERMERCADO TÁCTIL) */}
      {activeTab === 'shopping' && (
        <div className="space-y-4">
          {/* Barra de añadido rápido en 1 toque + Sincronización */}
          <div className="atelier-plate p-4 rounded-2xl space-y-3">
            <form onSubmit={handleQuickAddShopping} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={quickShopName}
                onChange={(e) => setQuickShopName(e.target.value)}
                placeholder="Añadir rápido (ej: Tomates cherry, Leche, Pan)..."
                className="flex-1 min-h-[48px] px-4 rounded-xl atelier-input text-sm"
              />
              <input
                type="text"
                value={quickShopQty}
                onChange={(e) => setQuickShopQty(e.target.value)}
                placeholder="Cantidad"
                className="sm:w-28 min-h-[48px] px-3.5 rounded-xl atelier-input text-sm font-mono"
              />
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl bg-ink text-plate font-semibold text-sm flex items-center justify-center gap-2 touch-press flex-shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Añadir</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleSyncShopping}
                  className="min-h-[42px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-moss" />
                  <span>Auto-Sincronizar Despensa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewShoppingModal(true)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink-secondary hover:text-ink text-xs font-semibold touch-press"
                >
                  + Con notas/categoría
                </button>
              </div>

              {sortedShopping.done.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCompleted}
                  className="min-h-[42px] px-3.5 rounded-xl bg-signal-soft text-signal border border-signal/30 text-xs font-semibold flex items-center gap-1.5 touch-press"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpiar tachados ({sortedShopping.done.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Lista interactiva táctil */}
          {shoppingItems.length === 0 ? (
            <div className="atelier-plate p-10 text-center rounded-[24px] space-y-2">
              <CheckCircle2 className="w-10 h-10 text-moss mx-auto" />
              <h3 className="font-editorial text-2xl text-ink">Lista al día</h3>
              <p className="text-xs sm:text-sm text-ink-muted max-w-sm mx-auto">
                Usa la barra superior para añadir productos o pulsa Auto-Sincronizar para revisar la despensa.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {[...sortedShopping.pending, ...sortedShopping.done].map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleToggleShopping(item)}
                  className={`min-h-[60px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-all touch-press ${
                    item.checked
                      ? 'bg-recessed/50 border-line opacity-55'
                      : 'atelier-plate hover:border-line-strong'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center border-2 flex-shrink-0 transition-colors ${
                        item.checked
                          ? 'bg-moss border-moss text-[#FAF8F3]'
                          : 'border-line-strong bg-recessed'
                      }`}
                    >
                      {item.checked && <Check className="w-4 h-4 stroke-[3]" />}
                    </span>

                    <div className="min-w-0">
                      <p className={`text-sm sm:text-base font-semibold truncate ${item.checked ? 'line-through text-ink-muted' : 'text-ink'}`}>
                        {item.name}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-ink-muted flex-wrap">
                        <span className="font-mono font-semibold text-moss">{item.quantity}</span>
                        <span>· {item.category}</span>
                        {item.fromMealPlan && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-moss-soft text-moss">
                            Auto
                          </span>
                        )}
                        {item.notes && <span className="truncate">— {item.notes}</span>}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteShoppingItem(item.id);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl text-ink-muted hover:text-signal hover:bg-signal-soft flex items-center justify-center flex-shrink-0 touch-press"
                    aria-label={`Eliminar ${item.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: EDITAR DÍA DE MENÚ */}
      <Modal
        isOpen={Boolean(editDayModal)}
        onClose={() => setEditDayModal(null)}
        title={`Menú · ${editDayModal?.label || ''}`}
        subtitle="Edita las tomas del día o selecciona una receta rápida"
      >
        <form onSubmit={handleSaveDayEdit} className="space-y-4">
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-ochre font-bold mb-1">
              Desayuno
            </label>
            <input
              type="text"
              value={editDayModal?.breakfast || ''}
              onChange={(e) => setEditDayModal({ ...editDayModal, breakfast: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-moss font-bold mb-1">
              Comida / Almuerzo
            </label>
            <input
              type="text"
              value={editDayModal?.lunch || ''}
              onFocus={() => setRecipeTargetSlot('lunch')}
              onChange={(e) => setEditDayModal({ ...editDayModal, lunch: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-cobalt font-bold mb-1">
              Cena
            </label>
            <input
              type="text"
              value={editDayModal?.dinner || ''}
              onFocus={() => setRecipeTargetSlot('dinner')}
              onChange={(e) => setEditDayModal({ ...editDayModal, dinner: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          {recipes.length > 0 && (
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Recetas rápidas (aplica a {recipeTargetSlot === 'dinner' ? 'Cena' : 'Comida'}):</span>
                <button
                  type="button"
                  onClick={() => setRecipeTargetSlot((s) => (s === 'lunch' ? 'dinner' : 'lunch'))}
                  className="font-mono text-[11px] font-bold text-ink underline"
                >
                  Cambiar a {recipeTargetSlot === 'lunch' ? 'Cena' : 'Comida'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto no-scrollbar">
                {recipes.map((rec) => (
                  <button
                    type="button"
                    key={rec.id}
                    onClick={() => setEditDayModal({ ...editDayModal, [recipeTargetSlot]: rec.name })}
                    className="min-h-[36px] px-3 py-1 rounded-xl bg-recessed hover:bg-moss-soft hover:text-moss border border-line text-xs text-ink-secondary transition-colors touch-press"
                  >
                    {rec.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditDayModal(null)}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press"
            >
              Guardar día
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: AÑADIR A DESPENSA */}
      <Modal
        isOpen={newPantryModal}
        onClose={() => setNewPantryModal(false)}
        title="Añadir a Despensa"
        subtitle="Registra el producto y su umbral mínimo de reposición"
      >
        <form onSubmit={handleCreatePantryItem} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Producto *</label>
            <input
              type="text"
              required
              placeholder="Ej: Leche entera, Huevos camperos..."
              value={pantryForm.name}
              onChange={(e) => setPantryForm({ ...pantryForm, name: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Zona</label>
              <select
                value={pantryForm.zone}
                onChange={(e) => setPantryForm({ ...pantryForm, zone: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              >
                <option value="nevera">Nevera</option>
                <option value="congelador">Congelador</option>
                <option value="despensa">Despensa</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
              <select
                value={pantryForm.category}
                onChange={(e) => setPantryForm({ ...pantryForm, category: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              >
                {['Lácteos', 'Huevos', 'Carnes', 'Pescados', 'Verduras', 'Frutas', 'Legumbres', 'Pastas', 'Aceites', 'General'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Cantidad</label>
              <input
                type="number"
                min="0"
                value={pantryForm.quantity}
                onChange={(e) => setPantryForm({ ...pantryForm, quantity: Number(e.target.value) })}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Unidad</label>
              <input
                type="text"
                value={pantryForm.unit}
                onChange={(e) => setPantryForm({ ...pantryForm, unit: e.target.value })}
                placeholder="ud, kg..."
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Mínimo</label>
              <input
                type="number"
                min="0"
                value={pantryForm.minQuantity}
                onChange={(e) => setPantryForm({ ...pantryForm, minQuantity: Number(e.target.value) })}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setNewPantryModal(false)}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press"
            >
              Guardar producto
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: AÑADIR A COMPRA CON DETALLE */}
      <Modal
        isOpen={newShoppingModal}
        onClose={() => setNewShoppingModal(false)}
        title="Añadir a Lista de Compra"
        subtitle="Producto con categoría y notas"
      >
        <form onSubmit={handleCreateShoppingItem} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Producto *</label>
            <input
              type="text"
              required
              placeholder="Ej: Aceite virgen extra, Papel cocina..."
              value={shoppingForm.name}
              onChange={(e) => setShoppingForm({ ...shoppingForm, name: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Cantidad</label>
              <input
                type="text"
                value={shoppingForm.quantity}
                onChange={(e) => setShoppingForm({ ...shoppingForm, quantity: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
              <input
                type="text"
                value={shoppingForm.category}
                onChange={(e) => setShoppingForm({ ...shoppingForm, category: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Notas</label>
            <input
              type="text"
              value={shoppingForm.notes}
              onChange={(e) => setShoppingForm({ ...shoppingForm, notes: e.target.value })}
              placeholder="Marca, sin gluten..."
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setNewShoppingModal(false)}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press"
            >
              Añadir
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default React.memo(MealsView);
