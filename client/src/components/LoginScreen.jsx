import React, { useState } from 'react';
import {
  ShieldCheck,
  User,
  Lock,
  Eye,
  EyeOff,
  Sun,
  Moon,
  ArrowRight,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { motion } from 'framer-motion';

const QUICK_PROFILES = [
  { id: 'Sergio', label: 'Sergio', subtitle: 'Administración' },
  { id: 'Irene', label: 'Irene', subtitle: 'Administración' }
];

export default function LoginScreen({
  api,
  onLoginSuccess,
  surfaceMode = 'ceramic',
  onToggleSurfaceMode
}) {
  const [username, setUsername] = useState('Sergio');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!username.trim() || !password) {
      setError('Introduce tu usuario y contraseña para continuar.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.login({
        username: username.trim(),
        password,
        rememberMe
      });
      if (result?.authenticated && result?.user) {
        onLoginSuccess?.(result.user);
      } else {
        setError('No se pudo validar la sesión.');
      }
    } catch (err) {
      setError(err.message || 'Usuario o contraseña incorrectos.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen atelier-canvas text-ink flex flex-col justify-between p-4 sm:p-6">
      {/* Cabecera mínima con marca y cambio de superficie */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-ink text-plate flex items-center justify-center font-mono text-xs font-bold tracking-tighter">
            H·OS
          </div>
          <div>
            <p className="font-editorial text-2xl leading-none text-ink">Hogar OS</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted mt-0.5">
              Acceso Protegido
            </p>
          </div>
        </div>

        {onToggleSurfaceMode && (
          <button
            type="button"
            onClick={onToggleSurfaceMode}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-plate border border-line hover:border-line-strong flex items-center justify-center text-ink touch-press"
            aria-label="Cambiar tema Día / Noche"
          >
            {surfaceMode === 'ceramic' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-ochre" />}
          </button>
        )}
      </div>

      {/* Tarjeta principal de Login */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="max-w-md w-full mx-auto my-6 atelier-plate rounded-[28px] p-5 sm:p-7 space-y-5"
      >
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-moss-soft text-moss border border-moss/30 font-mono text-[10px] font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            Sesión Cifrada · HttpOnly
          </span>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight">
            Consola del Hogar
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted">
            Selecciona tu perfil e introduce la clave para acceder a Economía, Domótica, Cocina y Archivo.
          </p>
        </div>

        {/* Selector rápido táctil Irene / Sergio */}
        <div className="space-y-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
            Perfil de Acceso
          </span>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_PROFILES.map((profile) => {
              const selected = username.trim().toLowerCase() === profile.id.toLowerCase();
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => {
                    setUsername(profile.id);
                    setError('');
                  }}
                  className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border text-left transition-all touch-press flex items-center gap-2.5 ${
                    selected
                      ? 'bg-ink text-plate border-ink shadow-plate'
                      : 'bg-recessed text-ink border-line hover:border-line-strong'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono text-xs font-bold flex-shrink-0 ${
                      selected ? 'bg-plate/15 text-plate' : 'bg-plate text-ink border border-line'
                    }`}
                  >
                    {profile.label[0]}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight">{profile.label}</p>
                    <p className={`text-[10.5px] leading-tight mt-0.5 ${selected ? 'text-plate/75' : 'text-ink-muted'}`}>
                      {profile.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-username" className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted block">
              Usuario
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Sergio o Irene"
                className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl bg-recessed border border-line focus:border-line-strong focus:outline-none text-sm text-ink"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted block">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Introduce tu contraseña"
                className="w-full min-h-[48px] pl-10 pr-12 rounded-2xl bg-recessed border border-line focus:border-line-strong focus:outline-none text-sm text-ink"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-ink-muted hover:text-ink"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-ink-secondary cursor-pointer select-none py-1">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--ink-primary)]"
            />
            <span>Mantener sesión iniciada 7 días en este dispositivo</span>
          </label>

          {error && (
            <div role="alert" className="p-3 rounded-2xl bg-signal-soft border border-signal/35 text-signal text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[52px] px-5 rounded-2xl bg-ink text-plate hover:opacity-90 disabled:opacity-50 font-semibold text-sm flex items-center justify-center gap-2 touch-press"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verificando credenciales...</span>
              </>
            ) : (
              <>
                <span>Entrar en Hogar OS</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </motion.div>

      <p className="max-w-md w-full mx-auto text-center font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted pb-2">
        Auditoría activa · Anti-fuerza bruta · TLS estricto
      </p>
    </div>
  );
}
