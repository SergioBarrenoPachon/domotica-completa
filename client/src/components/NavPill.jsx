import React, { memo } from 'react';
import {
  LayoutGrid,
  UtensilsCrossed,
  Landmark,
  Sliders,
  FolderArchive,
  Sun,
  Moon,
  Zap,
  Sparkles
} from 'lucide-react';
import { motion } from 'framer-motion';

const NAV_TABS = [
  { id: 'dashboard', code: '01', label: 'Inicio', icon: LayoutGrid },
  { id: 'meals', code: '02', label: 'Cocina', icon: UtensilsCrossed },
  { id: 'finance', code: '03', label: 'Economía', icon: Landmark },
  { id: 'domotics', code: '04', label: 'Domótica', icon: Sliders },
  { id: 'documents', code: '05', label: 'Archivo', icon: FolderArchive },
  { id: 'ai', code: '06', label: 'Asistente IA', mobileLabel: 'IA', icon: Sparkles }
];

function NavPillComponent({
  currentView,
  onChangeView,
  alertsCount = 0,
  shoppingPending = 0,
  surfaceMode = 'ceramic',
  onToggleSurfaceMode,
  powerWatts = 0
}) {
  const getBadge = (id) => {
    if (id === 'meals' && shoppingPending > 0) return { count: shoppingPending, tone: 'moss' };
    if (id === 'documents' && alertsCount > 0) return { count: alertsCount, tone: 'signal' };
    return null;
  };

  return (
    <>
      {/* 1. RAÍL ARQUITECTÓNICO IZQUIERDO (Tablet apaisada & Escritorio >= 1024px) */}
      <aside
        aria-label="Navegación principal"
        className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-[84px] xl:w-[232px] bg-plate border-r border-line flex-col justify-between py-5 px-3 xl:px-4 select-none"
      >
        <div className="space-y-7">
          {/* Marca de consola doméstica */}
          <button
            type="button"
            onClick={() => onChangeView('dashboard')}
            className="w-full flex items-center gap-3 px-2 py-1.5 rounded-2xl text-left group touch-press"
          >
            <div className="w-10 h-10 rounded-xl bg-ink text-plate flex items-center justify-center flex-shrink-0 font-mono text-xs font-bold tracking-tighter">
              H·OS
            </div>
            <div className="hidden xl:block min-w-0">
              <p className="font-editorial text-2xl leading-none text-ink tracking-tight">Hogar</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-muted mt-1">
                Consola 01
              </p>
            </div>
          </button>

          {/* Módulos numerados */}
          <nav className="space-y-1.5">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentView === tab.id;
              const badge = getBadge(tab.id);

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeView(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={tab.label}
                  className={`relative w-full min-h-[52px] px-3 xl:px-3.5 rounded-2xl flex items-center justify-center xl:justify-between gap-3 transition-all touch-press ${
                    isActive
                      ? 'bg-recessed text-ink border border-line-strong font-semibold'
                      : 'text-ink-muted hover:text-ink hover:bg-recessed/50 border border-transparent'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="railActiveBar"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute left-0 top-2.5 bottom-2.5 w-[3.5px] rounded-r-full bg-signal"
                    />
                  )}

                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`hidden xl:inline font-mono text-[10px] tabular ${isActive ? 'text-signal font-bold' : 'text-ink-muted/70'}`}>
                      {tab.code}
                    </span>
                    <Icon className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-ink stroke-[2.1]' : 'stroke-[1.7]'}`} />
                    <span className="hidden xl:inline text-sm truncate">
                      {tab.label}
                    </span>
                  </div>

                  {badge && (
                    <span
                      className={`xl:static absolute top-1.5 right-1.5 min-w-[20px] h-[20px] px-1.5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center tabular ${
                        badge.tone === 'signal'
                          ? 'bg-signal text-[#FAF8F3]'
                          : 'bg-moss text-[#FAF8F3]'
                      }`}
                    >
                      {badge.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Telemetría y conmutador de superficie en base del raíl */}
        <div className="space-y-2.5 pt-4 border-t border-line">
          <div className="hidden xl:flex items-center justify-between px-3 py-2.5 rounded-xl bg-recessed/80 border border-line text-xs">
            <span className="flex items-center gap-1.5 text-ink-muted font-medium">
              <Zap className="w-3.5 h-3.5 text-ochre" />
              Consumo
            </span>
            <span className="font-mono font-bold text-ink tabular">{powerWatts} W</span>
          </div>

          <button
            type="button"
            onClick={onToggleSurfaceMode}
            className="w-full min-h-[48px] px-3 rounded-2xl bg-recessed hover:bg-elevated border border-line hover:border-line-strong text-ink flex items-center justify-center xl:justify-between gap-2 transition-all touch-press"
            title={surfaceMode === 'ceramic' ? 'Cambiar a modo noche Obsidiana' : 'Cambiar a modo día Cerámica'}
          >
            <span className="flex items-center gap-2 text-xs font-semibold">
              {surfaceMode === 'ceramic' ? (
                <Moon className="w-4 h-4 text-ink-secondary" />
              ) : (
                <Sun className="w-4 h-4 text-ochre" />
              )}
              <span className="hidden xl:inline">
                {surfaceMode === 'ceramic' ? 'Modo Noche' : 'Modo Día'}
              </span>
            </span>
            <span className="hidden xl:inline font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              {surfaceMode === 'ceramic' ? 'CER' : 'OBS'}
            </span>
          </button>
        </div>
      </aside>

      {/* 2. CONSOLA TÁCTIL INFERIOR (Móvil & Tablet Vertical < 1024px) */}
      <nav
        data-mobile-dock="true"
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
      >
        <div className="max-w-lg mx-auto pointer-events-auto atelier-chrome rounded-[22px] p-1 flex items-center justify-between gap-0.5">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = currentView === tab.id;
            const badge = getBadge(tab.id);

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeView(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={tab.label}
                className={`relative flex-1 min-w-0 min-h-[54px] px-1 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors touch-press ${
                  isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="mobileDockActive"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-2xl bg-plate border border-line-strong shadow-plate"
                  />
                )}

                <div className="relative z-10">
                  <Icon className={`w-5 h-5 ${isActive ? 'text-signal stroke-[2.2]' : 'stroke-[1.7]'}`} />
                  {badge && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full font-mono text-[9.5px] font-bold flex items-center justify-center tabular ${
                        badge.tone === 'signal'
                          ? 'bg-signal text-[#FAF8F3]'
                          : 'bg-moss text-[#FAF8F3]'
                      }`}
                    >
                      {badge.count}
                    </span>
                  )}
                </div>

                <span className={`relative z-10 text-[10px] leading-tight whitespace-nowrap ${isActive ? 'font-bold text-ink' : 'font-medium text-ink-muted'}`}>
                  {tab.mobileLabel || tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

export default memo(NavPillComponent);
