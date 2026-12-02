import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from './services/api';
import Header from './components/Header';
import NavPill from './components/NavPill';
import DashboardView from './views/DashboardView';
import MealsView from './views/MealsView';
import FinanceView from './views/FinanceView';
import DomoticsView from './views/DomoticsView';
import DocumentsView from './views/DocumentsView';
import ErrorBoundary from './components/ErrorBoundary';
import FeedbackHost from './components/feedback/FeedbackHost';
import { notify } from './components/feedback/feedback';

const VIEWS = {
  dashboard: { slug: 'inicio', title: 'Inicio', code: '01' },
  meals: { slug: 'comidas', title: 'Cocina', code: '02' },
  finance: { slug: 'economia', title: 'Economía', code: '03' },
  domotics: { slug: 'domotica', title: 'Domótica', code: '04' },
  documents: { slug: 'documentos', title: 'Archivo', code: '05' }
};
const SLUG_TO_VIEW = Object.fromEntries(Object.entries(VIEWS).map(([id, v]) => [v.slug, id]));
const APP_TITLE = 'Hogar OS';

function viewFromHash() {
  const slug = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return SLUG_TO_VIEW[slug] || 'dashboard';
}

function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('hogar_surface_mode');
    return saved === 'obsidian' ? 'obsidian' : 'ceramic';
  } catch {
    return 'ceramic';
  }
}

export default function App() {
  const [currentView, setCurrentView] = useState(viewFromHash);
  const [surfaceMode, setSurfaceMode] = useState(getInitialTheme);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [financeDeepLink, setFinanceDeepLink] = useState(null);
  const isOnline = useOnlineStatus();

  // Lazy tab mounting: monta cada vista la primera vez que se visita y la mantiene en caché
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([viewFromHash()]));

  const lastSyncTimeRef = useRef(0);
  const scrollPositionsRef = useRef({});
  const currentViewRef = useRef(currentView);

  // Sincronizar tema con atributo HTML y meta theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', surfaceMode);
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', surfaceMode === 'obsidian' ? '#111110' : '#EFECE4');
    }
    try {
      localStorage.setItem('hogar_surface_mode', surfaceMode);
    } catch (_) {}
  }, [surfaceMode]);

  const handleToggleSurfaceMode = useCallback(() => {
    setSurfaceMode((prev) => (prev === 'ceramic' ? 'obsidian' : 'ceramic'));
  }, []);

  const fetchSummary = useCallback(async ({ silent = true } = {}) => {
    try {
      setIsRefreshing(true);
      const summary = await api.getDashboard();
      setDashboardSummary(summary);
      const now = Date.now();
      lastSyncTimeRef.current = now;
      setLastSyncAt(now);
      return true;
    } catch (err) {
      console.error('Error cargando resumen:', err);
      if (!silent) notify.error(err.message, { title: 'No se pudo sincronizar' });
      return false;
    } finally {
      setLoadingSummary(false);
      setTimeout(() => setIsRefreshing(false), 200);
    }
  }, []);

  const refreshDashboard = useCallback(() => fetchSummary({ silent: true }), [fetchSummary]);

  const handleManualSync = useCallback(async () => {
    const ok = await fetchSummary({ silent: false });
    setRefreshKey((prev) => prev + 1);
    if (ok) notify.success('Sistema sincronizado');
  }, [fetchSummary]);

  const activateView = useCallback((viewId) => {
    const prev = currentViewRef.current;
    if (prev === viewId) return;
    scrollPositionsRef.current[prev] = window.scrollY;
    currentViewRef.current = viewId;
    setVisitedTabs((prevSet) => {
      if (prevSet.has(viewId)) return prevSet;
      const next = new Set(prevSet);
      next.add(viewId);
      return next;
    });
    setCurrentView(viewId);
  }, []);

  const handleNavigate = useCallback((viewId, options = null) => {
    if (!VIEWS[viewId]) return;
    if (viewId === 'finance' && options?.tab) {
      setFinanceDeepLink({ ...options, nonce: Date.now() });
    }
    if (viewId === currentViewRef.current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.location.hash = `/${VIEWS[viewId].slug}`;
  }, []);

  useEffect(() => {
    const onHashChange = () => activateView(viewFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [activateView]);

  useLayoutEffect(() => {
    window.scrollTo(0, scrollPositionsRef.current[currentView] || 0);
    document.title = currentView === 'dashboard'
      ? `${APP_TITLE} · Consola Doméstica`
      : `${VIEWS[currentView].title} · ${APP_TITLE}`;
  }, [currentView]);

  useEffect(() => {
    fetchSummary();
    const handleSync = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSyncTimeRef.current > 60000) {
        fetchSummary();
      }
    };
    document.addEventListener('visibilitychange', handleSync);
    return () => document.removeEventListener('visibilitychange', handleSync);
  }, [fetchSummary]);

  const wasOfflineRef = useRef(false);
  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      notify.success('Conexión recuperada');
      fetchSummary();
      setRefreshKey((prev) => prev + 1);
    }
  }, [isOnline, fetchSummary]);

  const handleQuickToggleScene = useCallback(async (sceneId) => {
    try {
      const res = await api.activateScene(sceneId);
      notify.success(res?.scene?.name ? `Escena «${res.scene.name}» activada` : 'Escena activada');
      fetchSummary();
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      notify.error(err.message, { title: 'No se pudo activar la escena' });
    }
  }, [fetchSummary]);

  const alertsCount = useMemo(() => {
    return (dashboardSummary?.alerts?.criticalCount || 0) + (dashboardSummary?.alerts?.warningCount || 0);
  }, [dashboardSummary?.alerts]);

  const shoppingPending = useMemo(() => {
    return dashboardSummary?.meals?.shoppingPendingCount || 0;
  }, [dashboardSummary?.meals]);

  const paneStyle = (id) => ({ display: currentView === id ? 'block' : 'none' });

  return (
    <div className="min-h-screen atelier-canvas text-ink flex flex-col lg:flex-row selection:bg-signal selection:text-[#FAF8F3] relative">
      <a href="#main-content" className="skip-link">Saltar al contenido</a>

      {/* Navegación Dual: Raíl arquitectónico izquierdo (tablet apaisada / escritorio) + Dock táctil inferior (móvil) */}
      <NavPill
        currentView={currentView}
        onChangeView={handleNavigate}
        alertsCount={alertsCount}
        shoppingPending={shoppingPending}
        surfaceMode={surfaceMode}
        onToggleSurfaceMode={handleToggleSurfaceMode}
        powerWatts={dashboardSummary?.domotics?.totalPowerWatts || 0}
      />

      {/* Columna principal de contenido */}
      <div className="flex-1 min-w-0 flex flex-col lg:pl-[84px] xl:pl-[232px]">
        <Header
          dashboardSummary={dashboardSummary}
          onNavigate={handleNavigate}
          onManualSync={handleManualSync}
          isRefreshing={isRefreshing}
          lastSyncAt={lastSyncAt}
          surfaceMode={surfaceMode}
          onToggleSurfaceMode={handleToggleSurfaceMode}
          currentViewTitle={VIEWS[currentView]?.title}
          currentViewCode={VIEWS[currentView]?.code}
        />

        {/* Aviso sin conexión */}
        <AnimatePresence>
          {!isOnline && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="relative z-20 overflow-hidden"
              role="status"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3">
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-ochre-soft border border-ochre/40 text-ochre text-xs sm:text-sm font-semibold">
                  <WifiOff className="w-4 h-4 flex-shrink-0" />
                  <span>Sin conexión. Los cambios se guardarán cuando vuelva la red.</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 lg:pb-12 relative outline-none"
        >
          <ErrorBoundary onReset={handleManualSync}>
            {visitedTabs.has('dashboard') && (
              <section className="view-pane" style={paneStyle('dashboard')} aria-label="Inicio">
                <DashboardView
                  summary={dashboardSummary}
                  loading={loadingSummary}
                  onNavigate={handleNavigate}
                  onQuickToggleScene={handleQuickToggleScene}
                  onRefreshDashboard={refreshDashboard}
                  api={api}
                  refreshKey={refreshKey}
                />
              </section>
            )}

            {visitedTabs.has('meals') && (
              <section className="view-pane" style={paneStyle('meals')} aria-label="Cocina">
                <MealsView
                  api={api}
                  onRefreshDashboard={refreshDashboard}
                  refreshKey={refreshKey}
                />
              </section>
            )}

            {visitedTabs.has('finance') && (
              <section className="view-pane" style={paneStyle('finance')} aria-label="Economía">
                <FinanceView
                  api={api}
                  onRefreshDashboard={refreshDashboard}
                  refreshKey={refreshKey}
                  deepLink={financeDeepLink}
                />
              </section>
            )}

            {visitedTabs.has('domotics') && (
              <section className="view-pane" style={paneStyle('domotics')} aria-label="Domótica">
                <DomoticsView
                  api={api}
                  onRefreshDashboard={refreshDashboard}
                  refreshKey={refreshKey}
                />
              </section>
            )}

            {visitedTabs.has('documents') && (
              <section className="view-pane" style={paneStyle('documents')} aria-label="Archivo">
                <DocumentsView
                  api={api}
                  onRefreshDashboard={refreshDashboard}
                  refreshKey={refreshKey}
                />
              </section>
            )}
          </ErrorBoundary>
        </main>
      </div>

      <FeedbackHost />
    </div>
  );
}
