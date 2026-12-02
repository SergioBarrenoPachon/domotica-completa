import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { WifiOff, ScanFace, X, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';
import { api } from './services/api';
import Header from './components/Header';
import NavPill from './components/NavPill';
import LoginScreen from './components/LoginScreen';
import { detectPasskeyDeviceLabel } from './components/SecurityAuditModal';
import DashboardView from './views/DashboardView';
import MealsView from './views/MealsView';
import FinanceView from './views/FinanceView';
import DomoticsView from './views/DomoticsView';
import DocumentsView from './views/DocumentsView';
const AiAssistantView = React.lazy(() => import('./views/AiAssistantView'));
import ErrorBoundary from './components/ErrorBoundary';
import FeedbackHost from './components/feedback/FeedbackHost';
import { notify } from './components/feedback/feedback';

const VIEWS = {
  dashboard: { slug: 'inicio', title: 'Inicio', code: '01' },
  meals: { slug: 'comidas', title: 'Cocina', code: '02' },
  finance: { slug: 'economia', title: 'Economía', code: '03' },
  domotics: { slug: 'domotica', title: 'Domótica', code: '04' },
  documents: { slug: 'documentos', title: 'Archivo', code: '05' },
  ai: { slug: 'ia', title: 'Asistente IA', code: '06' }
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
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState(null);
  const [currentView, setCurrentView] = useState(viewFromHash);
  const [surfaceMode, setSurfaceMode] = useState(getInitialTheme);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [financeDeepLink, setFinanceDeepLink] = useState(null);
  const [faceIdBannerDismissed, setFaceIdBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('hogar_dismiss_faceid_banner') === '1';
    } catch {
      return false;
    }
  });
  const [enrollingFaceId, setEnrollingFaceId] = useState(false);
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

  const handleAiDataMutated = useCallback(() => {
    fetchSummary({ silent: true });
    setRefreshKey((prev) => prev + 1);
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
    let mounted = true;
    (async () => {
      try {
        const res = await api.getAuthMe();
        if (mounted && res?.authenticated && res?.user) {
          setAuthUser(res.user);
        }
      } catch (_) {
        if (mounted) setAuthUser(null);
      } finally {
        if (mounted) setAuthChecking(false);
      }
    })();

    const onExpired = () => {
      setAuthUser(null);
      setDashboardSummary(null);
      notify.warning('Tu sesión ha caducado. Vuelve a iniciar sesión.');
    };
    window.addEventListener('hogar:auth-expired', onExpired);
    return () => {
      mounted = false;
      window.removeEventListener('hogar:auth-expired', onExpired);
    };
  }, []);

  useEffect(() => {
    if (!authUser) return undefined;
    fetchSummary();
    const handleSync = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSyncTimeRef.current > 60000) {
        fetchSummary();
      }
    };
    document.addEventListener('visibilitychange', handleSync);
    return () => document.removeEventListener('visibilitychange', handleSync);
  }, [authUser, fetchSummary]);

  const handleLoginSuccess = useCallback((user) => {
    setAuthUser(user);
    setLoadingSummary(true);
    setRefreshKey((prev) => prev + 1);
    notify.success(`Bienvenido, ${user.displayName || user.username}`);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch (_) {}
    setAuthUser(null);
    setDashboardSummary(null);
    notify.info('Sesión cerrada correctamente');
  }, []);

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

  const canPromptFaceId =
    Boolean(authUser) &&
    Number(authUser?.passkeysCount || 0) === 0 &&
    !faceIdBannerDismissed &&
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    browserSupportsWebAuthn();

  const handleDismissFaceIdBanner = () => {
    setFaceIdBannerDismissed(true);
    try {
      sessionStorage.setItem('hogar_dismiss_faceid_banner', '1');
    } catch (_) {}
  };

  const handleQuickEnrollFaceId = async () => {
    if (enrollingFaceId) return;
    setEnrollingFaceId(true);
    try {
      const { challengeId, options } = await api.getPasskeyRegisterOptions();
      const attestation = await startRegistration({ optionsJSON: options });
      const res = await api.verifyPasskeyRegister({
        challengeId,
        response: attestation,
        label: detectPasskeyDeviceLabel()
      });
      setAuthUser((prev) => (prev ? { ...prev, passkeysCount: res?.passkeys?.length || 1 } : prev));
      setFaceIdBannerDismissed(true);
      notify.success('Face ID activado. La próxima vez entrarás sin contraseña.');
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        notify.info('Activación de Face ID cancelada');
      } else {
        notify.error(err.message || 'No se pudo activar Face ID');
      }
    } finally {
      setEnrollingFaceId(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen atelier-canvas text-ink flex items-center justify-center p-6">
        <div className="atelier-plate rounded-[24px] px-6 py-5 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-ink text-plate flex items-center justify-center font-mono text-xs font-bold mx-auto">
            H·OS
          </div>
          <p className="font-mono text-xs text-ink-muted">Verificando sesión segura...</p>
        </div>
        <FeedbackHost />
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <LoginScreen
          api={api}
          onLoginSuccess={handleLoginSuccess}
          surfaceMode={surfaceMode}
          onToggleSurfaceMode={handleToggleSurfaceMode}
        />
        <FeedbackHost />
      </>
    );
  }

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
          authUser={authUser}
          onLogout={handleLogout}
          api={api}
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
          className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 lg:px-8 pt-3.5 sm:pt-6 pb-28 lg:pb-12 relative outline-none"
        >
          {canPromptFaceId && (
            <div className="mb-4 p-3.5 sm:p-4 rounded-[20px] atelier-plate border-moss/35 bg-moss-soft/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-moss text-[#FAF8F3] flex items-center justify-center flex-shrink-0">
                  <ScanFace className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-ink">
                    ¿Activar Face ID en este dispositivo para entrar sin contraseña?
                  </p>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    Vincula este iPhone o Mac en 1 toque mediante WebAuthn / Llavero de iCloud.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  disabled={enrollingFaceId}
                  onClick={handleQuickEnrollFaceId}
                  className="min-h-[42px] px-4 rounded-xl bg-moss text-[#FAF8F3] hover:opacity-95 disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 touch-press whitespace-nowrap"
                >
                  {enrollingFaceId ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanFace className="w-4 h-4" />}
                  <span>{enrollingFaceId ? 'Activando...' : 'Activar Face ID'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismissFaceIdBanner}
                  className="min-h-[42px] px-3 rounded-xl bg-plate border border-line text-xs font-semibold text-ink-muted hover:text-ink touch-press"
                  aria-label="Ahora no"
                >
                  <X className="w-4 h-4 sm:hidden" />
                  <span className="hidden sm:inline">Ahora no</span>
                </button>
              </div>
            </div>
          )}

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
                  onOpenAi={() => handleNavigate('ai')}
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

            {visitedTabs.has('ai') && (
              <section className="view-pane" style={paneStyle('ai')} aria-label="Asistente IA">
                <React.Suspense
                  fallback={
                    <div className="atelier-plate rounded-[24px] p-8 text-center font-mono text-xs text-ink-muted">
                      Cargando Asistente IA...
                    </div>
                  }
                >
                  <AiAssistantView
                    api={api}
                    onNavigate={handleNavigate}
                    onDataMutated={handleAiDataMutated}
                    refreshKey={refreshKey}
                    dashboardSummary={dashboardSummary}
                  />
                </React.Suspense>
              </section>
            )}
          </ErrorBoundary>
        </main>
      </div>

      <FeedbackHost />
    </div>
  );
}
