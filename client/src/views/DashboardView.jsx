import React, { memo, useState } from 'react';
import {
  ArrowUpRight,
  Zap,
  Landmark,
  UtensilsCrossed,
  ShieldAlert,
  Film,
  Sunrise,
  Shield,
  Moon,
  Sparkles,
  Check,
  AlertCircle,
  AlertTriangle,
  Package,
  ShoppingBag,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { motion } from 'framer-motion';
import { round2, formatMoney } from '../utils/format';
import { notify } from '../components/feedback/feedback';

function getSceneIcon(iconName) {
  switch (iconName) {
    case 'Film': return Film;
    case 'Sunrise': return Sunrise;
    case 'Shield': return Shield;
    case 'Moon': return Moon;
    default: return Sparkles;
  }
}

function DashboardViewComponent({
  summary,
  loading,
  onNavigate,
  onQuickToggleScene,
  onRefreshDashboard,
  api
}) {
  const [togglingShopId, setTogglingShopId] = useState(null);

  const finance = summary?.finance || {
    totalIncome: 0,
    totalExpenses: 0,
    projectedBalance: 0,
    paidIncome: 0,
    paidExpenses: 0,
    totalCashBalance: 0,
    pendingExpensesCount: 0,
    pendingExpensesTotal: 0,
    upcoming7Days: []
  };
  const domotics = summary?.domotics || {
    activeDevicesCount: 0,
    totalDevicesCount: 0,
    totalPowerWatts: 0,
    scenes: []
  };
  const meals = summary?.meals || {
    today: null,
    shoppingPendingCount: 0,
    shoppingPreview: []
  };
  const alerts = summary?.alerts || {
    criticalCount: 0,
    warningCount: 0,
    criticalItems: [],
    warningItems: [],
    lowStockPantryCount: 0,
    lowStockItems: []
  };

  const totalIncome = round2(finance.totalIncome);
  const totalExpenses = round2(finance.totalExpenses);
  const projectedBalance = round2(totalIncome - totalExpenses);
  const paidIncome = round2(finance.paidIncome);
  const paidExpenses = round2(finance.paidExpenses);
  const totalCashBalance = round2(finance.totalCashBalance || 0);
  const upcoming7Days = (finance.upcoming7Days || []).slice(0, 4);
  const scenes = domotics.scenes || [];
  const totalAlerts = (alerts.criticalCount || 0) + (alerts.warningCount || 0) + (alerts.lowStockPantryCount || 0);

  const handleQuickCheckShop = async (item) => {
    if (!api || togglingShopId) return;
    try {
      setTogglingShopId(item.id);
      await api.toggleShoppingItem(item.id, !item.checked);
      notify.success(`«${item.name}» marcado como comprado`);
      if (onRefreshDashboard) onRefreshDashboard();
    } catch (err) {
      notify.error(err.message || 'No se pudo actualizar la compra');
    } finally {
      setTogglingShopId(null);
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-24 rounded-3xl bg-plate border border-line" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 h-72 rounded-3xl bg-plate border border-line" />
          <div className="lg:col-span-5 h-72 rounded-3xl bg-plate border border-line" />
        </div>
      </div>
    );
  }

  const paidIncomePct = totalIncome > 0 ? Math.min(100, Math.round((paidIncome / totalIncome) * 100)) : 0;
  const paidExpensePct = totalExpenses > 0 ? Math.min(100, Math.round((paidExpenses / totalExpenses) * 100)) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-5"
    >
      {/* 1. BANDA DE TELEMETRÍA EN VIVO (Un solo instrumento unificado, cero redundancia) */}
      <div className="atelier-plate rounded-[24px] overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-line">
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="p-4 sm:p-5 text-left hover:bg-recessed/40 transition-colors touch-press group"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Caja Bancos
            </span>
            <ArrowUpRight className="w-4 h-4 text-ink-muted group-hover:text-ink transition-colors" />
          </div>
          <p className="font-mono text-2xl sm:text-[28px] font-bold text-ink tabular tracking-tight mt-2">
            {formatMoney(totalCashBalance)}€
          </p>
          <p className="font-mono text-[11px] text-ink-muted mt-1 tabular">
            {finance.pendingExpensesCount || 0} recibos pend.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="p-4 sm:p-5 text-left hover:bg-recessed/40 transition-colors touch-press group"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Previsión Mes
            </span>
            <ArrowUpRight className="w-4 h-4 text-ink-muted group-hover:text-ink transition-colors" />
          </div>
          <p className={`font-mono text-2xl sm:text-[28px] font-bold tabular tracking-tight mt-2 ${projectedBalance >= 0 ? 'text-moss' : 'text-signal'}`}>
            {projectedBalance >= 0 ? `+${formatMoney(projectedBalance)}€` : `${formatMoney(projectedBalance)}€`}
          </p>
          <p className="font-mono text-[11px] text-ink-muted mt-1 tabular">
            +{formatMoney(totalIncome)}€ / -{formatMoney(totalExpenses)}€
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('domotics')}
          className="p-4 sm:p-5 text-left hover:bg-recessed/40 transition-colors touch-press group"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Domótica
            </span>
            <span className="font-mono text-[11px] font-bold text-ochre tabular">
              {domotics.totalPowerWatts} W
            </span>
          </div>
          <p className="font-mono text-2xl sm:text-[28px] font-bold text-ink tabular tracking-tight mt-2">
            {domotics.activeDevicesCount}
            <span className="text-base font-normal text-ink-muted">/{domotics.totalDevicesCount} ON</span>
          </p>
          <p className="font-mono text-[11px] text-ink-muted mt-1">
            Estancias en línea
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(alerts.criticalCount > 0 ? 'documents' : 'meals')}
          className="p-4 sm:p-5 text-left hover:bg-recessed/40 transition-colors touch-press group"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
              Atención
            </span>
            <span
              className={`w-2 h-2 rounded-full ${
                alerts.criticalCount > 0 ? 'bg-signal' : totalAlerts > 0 ? 'bg-ochre' : 'bg-moss'
              }`}
            />
          </div>
          <p className="font-mono text-2xl sm:text-[28px] font-bold text-ink tabular tracking-tight mt-2">
            {meals.shoppingPendingCount}
            <span className="text-base font-normal text-ink-muted"> compra</span>
          </p>
          <p className="font-mono text-[11px] text-ink-muted mt-1 tabular">
            {alerts.criticalCount + alerts.warningCount} garantías · {alerts.lowStockPantryCount} stock bajo
          </p>
        </button>
      </div>

      {/* 2. PANEL DE MANDO OPERATIVO ASIMÉTRICO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* BLOQUE A (7 cols): ESCENAS DOMÓTICAS + TESORERÍA INMEDIATA */}
        <div className="lg:col-span-7 space-y-5">
          {/* A1: Escenas Domóticas reales en 1 toque */}
          <section className="atelier-plate rounded-[24px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold text-signal">04</span>
                <h2 className="font-editorial text-2xl text-ink leading-none">Escenas del Hogar</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('domotics')}
                className="min-h-[40px] px-3 rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
              >
                <span>Estancias</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {scenes.map((scene) => {
                const Icon = getSceneIcon(scene.icon);
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onQuickToggleScene(scene.id)}
                    className={`min-h-[92px] p-3.5 rounded-2xl border text-left flex flex-col justify-between transition-all touch-press hardware-key ${
                      scene.active
                        ? 'bg-ink text-plate border-ink'
                        : 'bg-recessed/70 hover:bg-elevated text-ink border-line hover:border-line-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <Icon className={`w-4 h-4 ${scene.active ? 'text-signal' : 'text-ink-secondary'}`} />
                      <span
                        className={`w-2 h-2 rounded-full ${
                          scene.active ? 'bg-signal' : 'bg-line-strong'
                        }`}
                      />
                    </div>
                    <div className="mt-3">
                      <p className="text-xs sm:text-sm font-bold leading-tight truncate">{scene.name}</p>
                      <p className={`text-[10.5px] truncate mt-0.5 ${scene.active ? 'opacity-70' : 'text-ink-muted'}`}>
                        {scene.active ? 'Activa' : 'Ejecutar'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* A2: Flujo de Tesorería + Próximos 7 días */}
          <section className="atelier-plate rounded-[24px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold text-ochre">03</span>
                <h2 className="font-editorial text-2xl text-ink leading-none">Tesorería del Mes</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="min-h-[40px] px-3 rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
              >
                <span>Abrir Economía</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Barras de ejecución del mes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-recessed/70 border border-line space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-secondary font-medium">Ingresos cobrados</span>
                  <span className="font-mono font-bold text-moss tabular">{paidIncomePct}%</span>
                </div>
                <div className="h-2 rounded-full bg-plate border border-line overflow-hidden">
                  <div className="h-full bg-moss rounded-full transition-all duration-500" style={{ width: `${paidIncomePct}%` }} />
                </div>
                <p className="font-mono text-xs text-ink-muted tabular">
                  <strong className="text-ink">+{formatMoney(paidIncome)}€</strong> de +{formatMoney(totalIncome)}€
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-recessed/70 border border-line space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-secondary font-medium">Gastos liquidados</span>
                  <span className="font-mono font-bold text-ochre tabular">{paidExpensePct}%</span>
                </div>
                <div className="h-2 rounded-full bg-plate border border-line overflow-hidden">
                  <div className="h-full bg-ochre rounded-full transition-all duration-500" style={{ width: `${paidExpensePct}%` }} />
                </div>
                <p className="font-mono text-xs text-ink-muted tabular">
                  <strong className="text-ink">-{formatMoney(paidExpenses)}€</strong> de -{formatMoney(totalExpenses)}€
                </p>
              </div>
            </div>

            {/* Próximos recibos en 7 días */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Próximos 7 días
                </span>
                {upcoming7Days.length > 0 && (
                  <span className="font-mono text-xs font-bold text-signal tabular">
                    -{formatMoney(finance.upcoming7DaysTotal || 0)}€
                  </span>
                )}
              </div>

              {upcoming7Days.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-recessed/50 border border-line text-xs text-ink-muted flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-moss flex-shrink-0" />
                  <span>Sin cargos pendientes previstos para los próximos 7 días.</span>
                </div>
              ) : (
                <div className="divide-y divide-line rounded-2xl border border-line overflow-hidden bg-elevated/40">
                  {upcoming7Days.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate('finance')}
                      className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-recessed/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{item.title}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          Día {item.dayOfMonth} · {item.bankName || item.category}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-signal tabular flex-shrink-0">
                        -{formatMoney(item.amount)}€
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* BLOQUE B (5 cols): MENÚ DE HOY + COMPRA EN 1 TOQUE + VIGILANCIA */}
        <div className="lg:col-span-5 space-y-5">
          {/* B1: Menú de hoy y lista rápida táctil */}
          <section className="atelier-plate rounded-[24px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold text-moss">02</span>
                <h2 className="font-editorial text-2xl text-ink leading-none">
                  Cocina · {meals.today?.label || 'Hoy'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('meals')}
                className="min-h-[40px] px-3 rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
              >
                <span>Plan</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {meals.today && (
              <div className="divide-y divide-line rounded-2xl border border-line bg-recessed/45 overflow-hidden">
                {[
                  { label: 'Desayuno', value: meals.today.breakfast },
                  { label: 'Comida', value: meals.today.lunch, highlight: true },
                  { label: 'Cena', value: meals.today.dinner }
                ].map((slot) => (
                  <div key={slot.label} className="px-3.5 py-2.5 flex items-baseline gap-3">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted w-20 flex-shrink-0">
                      {slot.label}
                    </span>
                    <p className={`text-sm truncate ${slot.highlight ? 'font-bold text-ink' : 'text-ink-secondary'}`}>
                      {slot.value || 'Sin asignar'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Compra rápida en 1 toque */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Lista rápida ({meals.shoppingPendingCount})
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('meals')}
                  className="text-xs font-semibold text-moss hover:underline"
                >
                  Ver toda
                </button>
              </div>

              {meals.shoppingPreview?.length > 0 ? (
                <div className="space-y-1.5">
                  {meals.shoppingPreview.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={togglingShopId === item.id}
                      onClick={() => handleQuickCheckShop(item)}
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-recessed/60 hover:bg-elevated border border-line flex items-center justify-between gap-3 text-left transition-colors touch-press disabled:opacity-50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 h-6 rounded-lg border-2 border-line-strong flex items-center justify-center flex-shrink-0 text-transparent hover:border-moss">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-sm font-medium text-ink truncate">{item.name}</span>
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted flex-shrink-0">
                        {item.quantity}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-recessed/50 border border-line text-xs text-ink-muted">
                  Lista de la compra vacía.
                </div>
              )}
            </div>
          </section>

          {/* B2: Vigilancia de Garantías y Stock */}
          <section className="atelier-plate rounded-[24px] p-5 sm:p-6 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold text-plum">05</span>
                <h2 className="font-editorial text-2xl text-ink leading-none">Vigilancia & Archivo</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="min-h-[40px] px-3 rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink-secondary hover:text-ink flex items-center gap-1.5 touch-press"
              >
                <span>Archivo</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {totalAlerts === 0 ? (
              <div className="p-4 rounded-2xl bg-moss-soft border border-moss/30 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-moss flex-shrink-0" />
                <div className="text-xs sm:text-sm text-ink">
                  <p className="font-semibold">Todas las garantías y despensa al día</p>
                  <p className="text-ink-muted text-xs">Sin avisos pendientes en el hogar.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {alerts.criticalItems?.slice(0, 2).map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="w-full min-h-[48px] p-3 rounded-xl bg-signal-soft border border-signal/30 flex items-center justify-between gap-3 text-left touch-press"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertCircle className="w-4 h-4 text-signal flex-shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-ink truncate">{doc.title}</span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-signal flex-shrink-0">
                      {doc.daysLeft <= 0 ? 'Vencido' : `${doc.daysLeft}d`}
                    </span>
                  </button>
                ))}

                {alerts.warningItems?.slice(0, 2).map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="w-full min-h-[48px] p-3 rounded-xl bg-ochre-soft border border-ochre/30 flex items-center justify-between gap-3 text-left touch-press"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-ochre flex-shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-ink truncate">{doc.title}</span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-ochre flex-shrink-0">
                      {doc.daysLeft}d
                    </span>
                  </button>
                ))}

                {alerts.lowStockItems?.slice(0, 2).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate('meals')}
                    className="w-full min-h-[48px] p-3 rounded-xl bg-cobalt-soft border border-cobalt/30 flex items-center justify-between gap-3 text-left touch-press"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-4 h-4 text-cobalt flex-shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-ink truncate">{item.name}</span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-cobalt flex-shrink-0">
                      {item.quantity} {item.unit}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </motion.div>
  );
}

export default memo(DashboardViewComponent);
