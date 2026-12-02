import React, { useState, useEffect, memo } from 'react';
import {
  Bell,
  Database,
  RefreshCw,
  Sun,
  Moon,
  AlertCircle,
  AlertTriangle,
  Package,
  X,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import DatabaseStatusModal from './DatabaseStatusModal';
import SecurityAuditModal from './SecurityAuditModal';
import { formatRelativeSync } from '../utils/format';

// Reloj aislado: actualiza segundos sin re-renderizar el Header entero
const DigitalClock = memo(function DigitalClock() {
  const [timeStr, setTimeStr] = useState(() =>
    new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeStr(new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return <span className="font-mono tabular font-semibold tracking-tight">{timeStr}</span>;
});

function computeTimeMeta() {
  const now = new Date();
  const hour = now.getHours();
  let greeting = 'Buenas noches';
  if (hour >= 6 && hour < 13) greeting = 'Buenos días';
  else if (hour >= 13 && hour < 20) greeting = 'Buenas tardes';

  const formattedDate = now.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  return { greeting, formattedDate };
}

function HeaderComponent({
  dashboardSummary,
  onNavigate,
  onManualSync,
  isRefreshing = false,
  lastSyncAt = null,
  surfaceMode = 'ceramic',
  onToggleSurfaceMode,
  currentViewTitle = 'Inicio',
  currentViewCode = '01',
  authUser = null,
  onLogout = null,
  api = null
}) {
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [showDbModal, setShowDbModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [timeMeta, setTimeMeta] = useState(computeTimeMeta);
  const [syncTick, setSyncTick] = useState(0);

  // Recalcular saludo, fecha y texto de "hace X min" cada minuto (crucial en tablets de pared)
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeMeta(computeTimeMeta());
      setSyncTick((t) => t + 1);
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  const alerts = dashboardSummary?.alerts || {
    criticalCount: 0,
    warningCount: 0,
    criticalItems: [],
    warningItems: [],
    lowStockPantryCount: 0,
    lowStockItems: []
  };
  const totalAlertsCount =
    (alerts.criticalCount || 0) + (alerts.warningCount || 0) + (alerts.lowStockPantryCount || 0);

  const pgConnected = dashboardSummary?.database?.postgresConnected;
  const syncLabel = syncTick >= 0 ? formatRelativeSync(lastSyncAt) : '';

  return (
    <header className="sticky top-0 z-30 bg-[var(--bg-chrome)] backdrop-blur-xl border-b border-line transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
        {/* Izquierda: Coordenada de sección + Saludo editorial + Fecha */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <div className="lg:hidden w-9 h-9 rounded-xl bg-ink text-plate flex items-center justify-center flex-shrink-0 font-mono text-[11px] font-bold">
            {currentViewCode}
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h1 className="font-editorial text-[22px] sm:text-[28px] leading-none text-ink">
                {timeMeta.greeting}{authUser?.displayName ? `, ${authUser.displayName}` : ''}
              </h1>
              <span className="hidden sm:inline-block w-1 h-1 rounded-full bg-line-strong" aria-hidden="true" />
              <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                {timeMeta.formattedDate}
              </span>
            </div>
            <p className="sm:hidden font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted leading-tight mt-0.5">
              {currentViewTitle} · {timeMeta.formattedDate}
            </p>
          </div>
        </div>

        {/* Derecha: Instrumentos táctiles (Reloj, DB, Tema, Sync, Avisos) */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {/* Reloj digital de precisión */}
          <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-plate border border-line text-xs text-ink">
            <span className="w-1.5 h-1.5 rounded-full bg-signal" aria-hidden="true" />
            <DigitalClock />
          </div>

          {/* Estado Base de Datos */}
          <button
            type="button"
            onClick={() => setShowDbModal(true)}
            className="min-h-[44px] px-3 rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-ink-secondary hover:text-ink flex items-center gap-2 text-xs font-semibold transition-all touch-press"
            title="Estado del sistema, Neon PostgreSQL y copias de seguridad"
          >
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                pgConnected === false ? 'bg-ochre' : 'bg-moss'
              }`}
            />
            <Database className="w-3.5 h-3.5 opacity-80" />
            <span className="hidden xl:inline font-mono text-[11px]">
              {pgConnected === false ? 'Local' : 'Neon DB'}
            </span>
          </button>

          {/* Conmutador Día Cerámica / Noche Obsidiana (visible en móvil/tablet; en desktop también está en el raíl) */}
          <button
            type="button"
            onClick={onToggleSurfaceMode}
            className="lg:hidden min-h-[44px] min-w-[44px] rounded-xl bg-plate hover:bg-elevated border border-line text-ink flex items-center justify-center transition-all touch-press"
            aria-label={surfaceMode === 'ceramic' ? 'Activar modo noche Obsidiana' : 'Activar modo día Cerámica'}
            title={surfaceMode === 'ceramic' ? 'Modo Noche' : 'Modo Día'}
          >
            {surfaceMode === 'ceramic' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-ochre" />}
          </button>

          {/* Botón Sincronizar con marca temporal real */}
          {onManualSync && (
            <button
              type="button"
              onClick={onManualSync}
              disabled={isRefreshing}
              className="min-h-[44px] min-w-[44px] sm:px-3 rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-ink-secondary hover:text-ink flex items-center justify-center gap-2 transition-all touch-press disabled:opacity-60"
              title={`Sincronizar datos (${syncLabel})`}
              aria-label="Sincronizar datos"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-signal' : ''}`} />
              <span className="hidden xl:inline font-mono text-[11px] text-ink-muted">
                {syncLabel}
              </span>
            </button>
          )}

          {/* Botón Estudio de Seguridad, Logs y Cuenta */}
          {authUser && (
            <button
              type="button"
              onClick={() => setShowSecurityModal(true)}
              className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-ink-secondary hover:text-ink flex items-center justify-center gap-1.5 text-xs font-semibold transition-all touch-press"
              title="Estudio de seguridad, logs de auditoría y cuenta"
              aria-label="Seguridad y cuenta"
            >
              <ShieldCheck className="w-4 h-4 text-moss flex-shrink-0" />
              <span className="hidden sm:inline">{authUser.displayName || authUser.username}</span>
            </button>
          )}

          {/* Centro de Avisos */}
          <button
            type="button"
            onClick={() => setShowAlertsDrawer((prev) => !prev)}
            className={`relative min-h-[44px] min-w-[44px] px-3 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition-all touch-press ${
              totalAlertsCount > 0
                ? 'bg-signal-soft border-signal/35 text-signal'
                : 'bg-plate border-line text-ink-secondary hover:text-ink hover:border-line-strong'
            }`}
            aria-label="Abrir centro de avisos"
            aria-expanded={showAlertsDrawer}
          >
            <Bell className="w-4 h-4" />
            <span className="hidden md:inline">
              {totalAlertsCount > 0 ? `${totalAlertsCount} avisos` : 'Avisos'}
            </span>
            {totalAlertsCount > 0 && (
              <span className="md:hidden min-w-[18px] h-[18px] px-1 rounded-full bg-signal text-[#FAF8F3] font-mono text-[10px] font-bold flex items-center justify-center tabular">
                {totalAlertsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Cajón desplegable de Avisos */}
      <AnimatePresence>
        {showAlertsDrawer && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-line bg-plate"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                    Centro de Avisos
                  </span>
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-recessed text-ink tabular">
                    {totalAlertsCount}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAlertsDrawer(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
                  aria-label="Cerrar avisos"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {totalAlertsCount === 0 ? (
                <div className="py-4 px-4 rounded-2xl bg-recessed/70 border border-line flex items-center gap-3 text-sm text-ink-secondary">
                  <CheckCircle2 className="w-5 h-5 text-moss flex-shrink-0" />
                  <span>Todo en orden. Sin garantías próximas a vencer ni roturas de stock.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto no-scrollbar">
                  {alerts.criticalItems?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setShowAlertsDrawer(false);
                        onNavigate('documents');
                      }}
                      className="p-3.5 rounded-2xl bg-signal-soft border border-signal/30 text-left flex items-start gap-3 hover:border-signal transition-colors touch-press"
                    >
                      <AlertCircle className="w-4 h-4 text-signal flex-shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{item.title}</p>
                        <p className="font-mono text-[11px] text-signal mt-0.5">
                          {item.daysLeft <= 0 ? 'Vencido' : `Vence en ${item.daysLeft} d`}
                        </p>
                      </div>
                    </button>
                  ))}

                  {alerts.warningItems?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setShowAlertsDrawer(false);
                        onNavigate('documents');
                      }}
                      className="p-3.5 rounded-2xl bg-ochre-soft border border-ochre/30 text-left flex items-start gap-3 hover:border-ochre transition-colors touch-press"
                    >
                      <AlertTriangle className="w-4 h-4 text-ochre flex-shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{item.title}</p>
                        <p className="font-mono text-[11px] text-ochre mt-0.5">
                          Quedan {item.daysLeft} d
                        </p>
                      </div>
                    </button>
                  ))}

                  {alerts.lowStockItems?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setShowAlertsDrawer(false);
                        onNavigate('meals');
                      }}
                      className="p-3.5 rounded-2xl bg-cobalt-soft border border-cobalt/30 text-left flex items-start gap-3 hover:border-cobalt transition-colors touch-press"
                    >
                      <Package className="w-4 h-4 text-cobalt flex-shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{item.name}</p>
                        <p className="font-mono text-[11px] text-cobalt mt-0.5">
                          Stock: {item.quantity} {item.unit} ({item.zone})
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <DatabaseStatusModal
        isOpen={showDbModal}
        onClose={() => setShowDbModal(false)}
        onOpenShortcuts={() => {
          setShowDbModal(false);
          onNavigate('finance', { tab: 'expenses', subTab: 'shortcuts' });
        }}
      />

      {api && (
        <SecurityAuditModal
          isOpen={showSecurityModal}
          onClose={() => setShowSecurityModal(false)}
          api={api}
          authUser={authUser}
          onLogout={async () => {
            setShowSecurityModal(false);
            await onLogout?.();
          }}
        />
      )}
    </header>
  );
}

export default memo(HeaderComponent);
