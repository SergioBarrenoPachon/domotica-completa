import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Power,
  Settings,
  RefreshCw,
  Film,
  Sunrise,
  Shield,
  Moon,
  Zap,
  Sparkles,
  Sun,
  ArrowUp,
  ArrowDown,
  Square,
  Wifi,
  Plus,
  Minus,
  Thermometer,
  Blinds,
  Plug
} from 'lucide-react';
import { motion } from 'framer-motion';
import Modal from '../components/Modal';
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

/**
 * Fader táctil de precisión mecanizado (inspirado en hardware Braun / Teenage Engineering).
 * Actualiza el estado local en 60fps mientras el dedo arrastra y solo envía la petición HTTP
 * al soltar o tras el debounce — eliminando por completo la tormenta de escrituras en disco/Neon.
 */
function TactileFader({
  value = 0,
  min = 0,
  max = 100,
  disabled = false,
  accent = 'ochre',
  label,
  onCommit
}) {
  const [localVal, setLocalVal] = useState(value);
  const trackRef = useRef(null);
  const draggingRef = useRef(false);
  const latestValRef = useRef(value);

  useEffect(() => {
    if (!draggingRef.current) {
      setLocalVal(value);
      latestValRef.current = value;
    }
  }, [value]);

  const computeFromClientX = (clientX) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return latestValRef.current;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(min + ratio * (max - min));
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    draggingRef.current = true;
    const next = computeFromClientX(e.clientX);
    latestValRef.current = next;
    setLocalVal(next);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current || disabled) return;
    const next = computeFromClientX(e.clientX);
    latestValRef.current = next;
    setLocalVal(next);
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onCommit(latestValRef.current);
  };

  const stepBy = (delta) => {
    if (disabled) return;
    const next = Math.min(max, Math.max(min, localVal + delta));
    latestValRef.current = next;
    setLocalVal(next);
    onCommit(next);
  };

  const pct = Math.min(100, Math.max(0, ((localVal - min) / (max - min)) * 100));
  const fillClass = accent === 'cobalt' ? 'bg-cobalt' : 'bg-ochre';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted">{label}</span>
        <span className="font-mono text-sm font-bold text-ink tabular">{localVal}%</span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => stepBy(-10)}
          disabled={disabled}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press disabled:opacity-35 flex-shrink-0"
          aria-label={`Reducir ${label} 10%`}
        >
          <Minus className="w-4 h-4" />
        </button>

        {/* Pista táctil de arrastre directo (44px alto) */}
        <div
          ref={trackRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={localVal}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); stepBy(5); }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); stepBy(-5); }
          }}
          style={{ touchAction: 'none' }}
          className={`relative flex-1 h-[44px] rounded-xl bg-recessed border border-line-strong overflow-hidden select-none ${
            disabled ? 'opacity-35 pointer-events-none' : 'cursor-ew-resize'
          }`}
        >
          {/* Barra de relleno proporcional */}
          <div
            className={`absolute inset-y-0 left-0 ${fillClass} opacity-25 transition-[width] duration-75`}
            style={{ width: `${pct}%` }}
          />
          {/* Marcas de graduación tipo instrumento */}
          <div className="absolute inset-0 flex items-center justify-between px-3 pointer-events-none">
            {[20, 40, 60, 80].map((tick) => (
              <span key={tick} className="w-[1px] h-2.5 bg-line-strong opacity-60" />
            ))}
          </div>
          {/* Cursor deslizante físico */}
          <div
            className="absolute top-1 bottom-1 w-3 rounded-md bg-ink shadow-plate transition-[left] duration-75 pointer-events-none"
            style={{ left: `calc(${pct}% - ${pct > 90 ? 14 : pct < 10 ? 2 : 6}px)` }}
          />
        </div>

        <button
          type="button"
          onClick={() => stepBy(10)}
          disabled={disabled}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press disabled:opacity-35 flex-shrink-0"
          aria-label={`Aumentar ${label} 10%`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/** Indicador arquitectónico de lamas de persiana */
function BlindVisual({ position = 0 }) {
  const closedRatio = Math.max(0, Math.min(100, 100 - position));
  return (
    <div className="w-10 h-10 rounded-xl bg-recessed border border-line overflow-hidden relative flex-shrink-0" aria-hidden="true">
      <div
        className="absolute inset-x-0 top-0 bg-ink/80 transition-all duration-300 flex flex-col justify-evenly px-1"
        style={{ height: `${closedRatio}%` }}
      >
        <span className="block h-[1px] bg-plate/35" />
        <span className="block h-[1px] bg-plate/35" />
        <span className="block h-[1px] bg-plate/35" />
      </div>
    </div>
  );
}

function DomoticsView({ api, onRefreshDashboard, refreshKey }) {
  const [domoticsData, setDomoticsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState('all');
  const [configModal, setConfigModal] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [connectorForm, setConnectorForm] = useState({
    ewelink: { appId: '', appSecret: '', region: 'eu', email: '', mode: 'simulated' },
    homeAssistant: { baseUrl: '', token: '', webhookUrl: '', mode: 'simulated' }
  });

  const loadDomotics = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getDomotics();
      setDomoticsData(data);
      if (data?.connectors) {
        setConnectorForm({
          ewelink: {
            appId: data.connectors.ewelink?.appId || '',
            appSecret: data.connectors.ewelink?.appSecret || '',
            region: data.connectors.ewelink?.region || 'eu',
            email: data.connectors.ewelink?.email || '',
            mode: data.connectors.ewelink?.mode || 'simulated'
          },
          homeAssistant: {
            baseUrl: data.connectors.homeAssistant?.baseUrl || '',
            token: data.connectors.homeAssistant?.token || '',
            webhookUrl: data.connectors.homeAssistant?.webhookUrl || '',
            mode: data.connectors.homeAssistant?.mode || 'simulated'
          }
        });
      }
    } catch (err) {
      notify.error(err.message || 'Error cargando domótica');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadDomotics();
  }, [loadDomotics, refreshKey]);

  const handleToggleDevice = async (id) => {
    // Actualización optimista inmediata para sensación táctil instantánea
    setDomoticsData((prev) => ({
      ...prev,
      devices: (prev?.devices || []).map((d) => (d.id === id ? { ...d, state: !d.state } : d))
    }));
    try {
      const updated = await api.toggleDevice(id);
      setDomoticsData((prev) => ({
        ...prev,
        devices: (prev?.devices || []).map((d) => (d.id === id ? updated : d))
      }));
      onRefreshDashboard?.();
    } catch (err) {
      notify.error('No se pudo conmutar el dispositivo');
      loadDomotics();
    }
  };

  const handleUpdateDeviceProp = async (id, propName, value) => {
    setDomoticsData((prev) => ({
      ...prev,
      devices: (prev?.devices || []).map((d) => (d.id === id ? { ...d, [propName]: value } : d))
    }));
    try {
      const updated = await api.updateDevice(id, { [propName]: value });
      setDomoticsData((prev) => ({
        ...prev,
        devices: (prev?.devices || []).map((d) => (d.id === id ? updated : d))
      }));
      onRefreshDashboard?.();
    } catch (err) {
      notify.error('Error actualizando dispositivo');
      loadDomotics();
    }
  };

  const handleActivateScene = async (sceneId) => {
    try {
      const res = await api.activateScene(sceneId);
      setDomoticsData((prev) => ({
        ...prev,
        scenes: (prev?.scenes || []).map((s) => ({ ...s, active: s.id === sceneId })),
        devices: res.devices || prev?.devices || []
      }));
      notify.success(res?.scene?.name ? `Escena «${res.scene.name}» activada` : 'Escena activada');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error activando escena');
    }
  };

  const handleSyncDevices = async (type = 'ewelink') => {
    try {
      setIsSyncing(true);
      const res = await api.syncDevices(type);
      setDomoticsData((prev) => ({
        ...prev,
        devices: res.data?.devices || prev?.devices || []
      }));
      notify.success(res.message || 'Dispositivos sincronizados');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error sincronizando dispositivos');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveConnectors = async (e) => {
    e.preventDefault();
    try {
      await api.updateConnector('ewelink', connectorForm.ewelink);
      await api.updateConnector('homeAssistant', connectorForm.homeAssistant);
      setConfigModal(false);
      notify.success('Credenciales domóticas guardadas');
      loadDomotics();
    } catch (err) {
      notify.error(err.message || 'Error guardando configuración');
    }
  };

  const rooms = domoticsData?.rooms || [];
  const devices = domoticsData?.devices || [];
  const scenes = domoticsData?.scenes || [];
  const connectors = domoticsData?.connectors || {};

  const filteredDevices = devices.filter((d) => activeRoomId === 'all' || d.roomId === activeRoomId);
  const activeCount = devices.filter((d) => d.state).length;
  const totalWatts = devices.reduce((sum, d) => sum + (d.state ? (d.powerWatts || 0) : 0), 0);

  return (
    <div className="space-y-5">
      {/* Cabecera de consola domótica */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-muted">
            Módulo 04 · Control de Estancias
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight mt-0.5">
            Domótica y Clima
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="min-h-[44px] px-3.5 rounded-xl bg-plate border border-line flex items-center gap-2 text-xs">
            <Zap className="w-3.5 h-3.5 text-ochre" />
            <span className="font-mono font-bold text-ink tabular">{totalWatts} W</span>
            <span className="text-ink-muted">·</span>
            <span className="font-mono text-ink-secondary tabular">{activeCount}/{devices.length} ON</span>
          </div>

          <button
            type="button"
            onClick={() => handleSyncDevices('ewelink')}
            disabled={isSyncing}
            className="min-h-[44px] px-4 rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-ink font-semibold text-xs flex items-center gap-2 touch-press disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-cobalt ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Sincronizando' : 'Sincronizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfigModal(true)}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-ink-secondary hover:text-ink flex items-center justify-center touch-press"
            aria-label="Configurar conectores"
            title="Conectores eWeLink y Home Assistant"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 1. CONSOLA DE ESCENAS (Teclas físicas) */}
      <section className="atelier-plate rounded-[24px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted">
            Escenas Rápidas
          </span>
          <span className="font-mono text-[11px] text-ink-muted">1 toque</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {scenes.map((scene) => {
            const Icon = getSceneIcon(scene.icon);
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => handleActivateScene(scene.id)}
                className={`min-h-[76px] p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all touch-press hardware-key ${
                  scene.active
                    ? 'bg-ink text-plate border-ink'
                    : 'bg-recessed/65 hover:bg-elevated text-ink border-line hover:border-line-strong'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                    scene.active
                      ? 'bg-plate/15 border-plate/20 text-signal'
                      : 'bg-plate border-line text-ink-secondary'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{scene.name}</p>
                  <p className={`text-[11px] truncate ${scene.active ? 'opacity-75' : 'text-ink-muted'}`}>
                    {scene.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. SELECTOR DE ESTANCIAS */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setActiveRoomId('all')}
          className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-shrink-0 border transition-all touch-press ${
            activeRoomId === 'all'
              ? 'bg-ink text-plate border-ink'
              : 'bg-plate text-ink-secondary border-line hover:border-line-strong hover:text-ink'
          }`}
        >
          <span>Todas</span>
          <span className={`font-mono text-[11px] tabular ${activeRoomId === 'all' ? 'opacity-80' : 'text-ink-muted'}`}>
            {devices.length}
          </span>
        </button>

        {rooms.map((room) => {
          const roomDevices = devices.filter((d) => d.roomId === room.id);
          const roomOn = roomDevices.filter((d) => d.state).length;
          const isActive = activeRoomId === room.id;

          return (
            <button
              key={room.id}
              type="button"
              onClick={() => setActiveRoomId(room.id)}
              className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-shrink-0 border transition-all touch-press ${
                isActive
                  ? 'bg-ink text-plate border-ink'
                  : 'bg-plate text-ink-secondary border-line hover:border-line-strong hover:text-ink'
              }`}
            >
              <span>{room.name}</span>
              <span
                className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular ${
                  isActive
                    ? 'bg-plate/15 text-plate'
                    : roomOn > 0
                    ? 'bg-moss-soft text-moss font-bold'
                    : 'bg-recessed text-ink-muted'
                }`}
              >
                {roomOn}/{roomDevices.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. MATRIZ DE DISPOSITIVOS TÁCTILES */}
      {loading && devices.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-3xl bg-plate border border-line" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDevices.map((device) => {
            const isOn = device.state === true;

            return (
              <motion.div
                key={device.id}
                layout
                className={`atelier-plate p-5 rounded-[24px] flex flex-col justify-between gap-4 transition-colors ${
                  isOn ? 'border-line-strong' : 'opacity-90'
                }`}
              >
                {/* Cabecera del módulo + Interruptor mecánico */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {device.type === 'blind' ? (
                      <BlindVisual position={device.position || 0} />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border transition-colors ${
                          isOn
                            ? device.type === 'light'
                              ? 'bg-ochre-soft border-ochre/40 text-ochre'
                              : device.type === 'climate'
                              ? 'bg-cobalt-soft border-cobalt/40 text-cobalt'
                              : 'bg-moss-soft border-moss/40 text-moss'
                            : 'bg-recessed border-line text-ink-muted'
                        }`}
                      >
                        {device.type === 'light' ? (
                          <Sun className="w-5 h-5" />
                        ) : device.type === 'climate' ? (
                          <Thermometer className="w-5 h-5" />
                        ) : (
                          <Plug className="w-5 h-5" />
                        )}
                      </div>
                    )}

                    <div className="min-w-0">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted flex items-center gap-1.5">
                        <span>{device.connector === 'ewelink' ? 'eWeLink' : 'Home Assistant'}</span>
                        {device.powerWatts > 0 && isOn && (
                          <span className="text-ochre font-bold tabular">· {device.powerWatts} W</span>
                        )}
                      </span>
                      <h3 className="text-base font-bold text-ink truncate mt-0.5">{device.name}</h3>
                      <p className="text-xs text-ink-muted truncate">{device.model || 'Dispositivo'}</p>
                    </div>
                  </div>

                  {/* Interruptor mecánico físico (56×34px) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    aria-label={isOn ? `Apagar ${device.name}` : `Encender ${device.name}`}
                    onClick={() => handleToggleDevice(device.id)}
                    className={`w-[58px] h-[34px] rounded-full p-1 flex items-center transition-colors flex-shrink-0 border touch-press ${
                      isOn
                        ? 'bg-signal border-signal justify-end'
                        : 'bg-recessed border-line-strong justify-start'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                      className="w-6 h-6 rounded-full bg-[#FAF8F3] shadow-plate flex items-center justify-center"
                    >
                      <Power className={`w-3.5 h-3.5 ${isOn ? 'text-signal' : 'text-[#78736A]'}`} />
                    </motion.span>
                  </button>
                </div>

                {/* Regulador de Luz */}
                {device.type === 'light' && (
                  <div className="pt-3 border-t border-line">
                    <TactileFader
                      label="Intensidad"
                      value={device.brightness || 0}
                      disabled={!isOn}
                      accent="ochre"
                      onCommit={(val) => handleUpdateDeviceProp(device.id, 'brightness', val)}
                    />
                  </div>
                )}

                {/* Control de Persiana Motorizada */}
                {device.type === 'blind' && (
                  <div className="pt-3 border-t border-line space-y-3">
                    <TactileFader
                      label="Apertura"
                      value={device.position || 0}
                      accent="cobalt"
                      onCommit={(val) => handleUpdateDeviceProp(device.id, 'position', val)}
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateDeviceProp(device.id, 'position', 100)}
                        className="min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink flex items-center justify-center gap-1 touch-press"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>Subir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateDeviceProp(device.id, 'position', device.position || 0)}
                        className="min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ochre flex items-center justify-center gap-1 touch-press"
                      >
                        <Square className="w-3 h-3" />
                        <span>Parar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateDeviceProp(device.id, 'position', 0)}
                        className="min-h-[44px] rounded-xl bg-recessed hover:bg-elevated border border-line text-xs font-semibold text-ink flex items-center justify-center gap-1 touch-press"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                        <span>Bajar</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Termostato / Climatización */}
                {device.type === 'climate' && (
                  <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted block">
                        Ambiente
                      </span>
                      <span className="font-mono text-xl font-bold text-ink tabular">
                        {device.currentTemp || 24}°C
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOn}
                        onClick={() => handleUpdateDeviceProp(device.id, 'targetTemp', Math.max(16, (device.targetTemp || 22) - 1))}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press disabled:opacity-35"
                        aria-label="Bajar temperatura"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-mono text-xl font-bold text-cobalt tabular min-w-[58px] text-center">
                        {device.targetTemp || 22}°C
                      </span>
                      <button
                        type="button"
                        disabled={!isOn}
                        onClick={() => handleUpdateDeviceProp(device.id, 'targetTemp', Math.min(30, (device.targetTemp || 22) + 1))}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-recessed hover:bg-elevated border border-line text-ink flex items-center justify-center touch-press disabled:opacity-35"
                        aria-label="Subir temperatura"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Modal: Configuración de conectores */}
      <Modal
        isOpen={configModal}
        onClose={() => setConfigModal(false)}
        title="Conectores Domóticos"
        subtitle="Credenciales API de eWeLink (Sonoff) y puente Home Assistant"
      >
        <form onSubmit={handleSaveConnectors} className="space-y-4">
          <div className="p-4 rounded-2xl bg-recessed border border-line space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                <Wifi className="w-4 h-4 text-cobalt" />
                eWeLink / Sonoff Cloud
              </h4>
              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-plate border border-line text-ink-secondary">
                {connectors.ewelink?.mode === 'live' ? 'En vivo' : 'Simulado'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">App ID</label>
                <input
                  type="text"
                  value={connectorForm.ewelink.appId}
                  onChange={(e) => setConnectorForm({ ...connectorForm, ewelink: { ...connectorForm.ewelink, appId: e.target.value } })}
                  placeholder="ewelink_app_id"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">App Secret</label>
                <input
                  type="password"
                  value={connectorForm.ewelink.appSecret}
                  onChange={(e) => setConnectorForm({ ...connectorForm, ewelink: { ...connectorForm.ewelink, appSecret: e.target.value } })}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Email</label>
                <input
                  type="email"
                  value={connectorForm.ewelink.email}
                  onChange={(e) => setConnectorForm({ ...connectorForm, ewelink: { ...connectorForm.ewelink, email: e.target.value } })}
                  placeholder="cuenta@ejemplo.com"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Región</label>
                <select
                  value={connectorForm.ewelink.region}
                  onChange={(e) => setConnectorForm({ ...connectorForm, ewelink: { ...connectorForm.ewelink, region: e.target.value } })}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
                >
                  <option value="eu">Europa (EU)</option>
                  <option value="us">América (US)</option>
                  <option value="as">Asia (AS)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-recessed border border-line space-y-3">
            <h4 className="text-sm font-bold text-ink flex items-center gap-2">
              <Blinds className="w-4 h-4 text-plum" />
              Home Assistant / Webhook
            </h4>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">URL de Instancia</label>
              <input
                type="text"
                value={connectorForm.homeAssistant.baseUrl}
                onChange={(e) => setConnectorForm({ ...connectorForm, homeAssistant: { ...connectorForm.homeAssistant, baseUrl: e.target.value } })}
                placeholder="http://homeassistant.local:8123"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">URL Webhook</label>
              <input
                type="text"
                value={connectorForm.homeAssistant.webhookUrl}
                onChange={(e) => setConnectorForm({ ...connectorForm, homeAssistant: { ...connectorForm.homeAssistant, webhookUrl: e.target.value } })}
                placeholder="https://hook.eu.home-assistant.io/..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl atelier-input text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setConfigModal(false)}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary hover:text-ink font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default React.memo(DomoticsView);
