import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  FileText,
  KeyRound,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Loader2,
  Activity,
  ScanFace,
  Trash2,
  Plus
} from 'lucide-react';
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';
import Modal from './Modal';
import { notify, confirmDialog } from './feedback/feedback';

export function detectPasskeyDeviceLabel() {
  if (typeof navigator === 'undefined') return 'Dispositivo Face ID';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone · Face ID';
  if (/iPad/i.test(ua)) return 'iPad · Face ID / Touch ID';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac · Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  if (/Android/i.test(ua)) return 'Android · Biometría';
  return 'Passkey Biométrica';
}

export default function SecurityAuditModal({
  isOpen,
  onClose,
  api,
  authUser,
  onLogout
}) {
  const [tab, setTab] = useState('study'); // 'study' | 'logs' | 'account'
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(false);

  // Face ID / Passkeys
  const [registeringPasskey, setRegisteringPasskey] = useState(false);
  const webauthnSupported =
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    browserSupportsWebAuthn();

  // Cambio de contraseña
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSecurityAudit(80);
      setAudit(data);
    } catch (err) {
      notify.error(err.message || 'No se pudo cargar el estudio de seguridad');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (isOpen) {
      loadAudit();
    }
  }, [isOpen, loadAudit]);

  const handleRegisterFaceId = async () => {
    if (registeringPasskey) return;
    setRegisteringPasskey(true);
    try {
      const { challengeId, options } = await api.getPasskeyRegisterOptions();
      const attestation = await startRegistration({ optionsJSON: options });
      await api.verifyPasskeyRegister({
        challengeId,
        response: attestation,
        label: detectPasskeyDeviceLabel()
      });
      notify.success('Face ID / Passkey activado en este dispositivo');
      await loadAudit();
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        notify.info('Registro de Face ID cancelado');
      } else {
        notify.error(err.message || 'No se pudo activar Face ID');
      }
    } finally {
      setRegisteringPasskey(false);
    }
  };

  const handleDeletePasskey = async (pk) => {
    const ok = await confirmDialog({
      title: 'Desvincular Face ID',
      message: `¿Quitar «${pk.label}» de la lista de dispositivos con acceso biométrico?`,
      confirmText: 'Desvincular',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deletePasskey(pk.id);
      notify.info('Dispositivo Face ID desvinculado');
      await loadAudit();
    } catch (err) {
      notify.error(err.message || 'No se pudo desvincular');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (savingPw) return;
    if (newPassword.length < 8) {
      notify.warning('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify.warning('Las contraseñas nuevas no coinciden');
      return;
    }

    setSavingPw(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      notify.success(res.message || 'Contraseña actualizada correctamente');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadAudit();
    } catch (err) {
      notify.error(err.message || 'No se pudo cambiar la contraseña');
    } finally {
      setSavingPw(false);
    }
  };

  const stats24 = audit?.stats?.last24h || {};
  const passkeys = audit?.passkeys || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Seguridad y Auditoría"
      subtitle={`Sesión de ${authUser?.displayName || authUser?.username || 'Usuario'}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Pestañas táctiles */}
        <div className="p-1 rounded-2xl bg-recessed border border-line grid grid-cols-3 gap-1">
          {[
            { id: 'study', label: 'Estudio', icon: ShieldCheck },
            { id: 'logs', label: 'Logs', icon: FileText },
            { id: 'account', label: 'Cuenta', icon: KeyRound }
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[42px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all touch-press ${
                  active ? 'bg-plate text-ink border border-line-strong shadow-plate' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* PESTAÑA 1: ESTUDIO DE SEGURIDAD */}
        {tab === 'study' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-recessed border border-line flex items-center justify-between gap-3 flex-wrap">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted block">
                  Nivel de Protección en Vivo
                </span>
                <p className="font-editorial text-3xl text-ink leading-none mt-1 tabular">
                  {audit ? `${audit.score}% (${audit.passedCount}/${audit.totalCount})` : 'Evaluando...'}
                </p>
              </div>
              <button
                type="button"
                onClick={loadAudit}
                disabled={loading}
                className="min-h-[40px] px-3 rounded-xl bg-plate border border-line text-xs font-semibold text-ink flex items-center gap-1.5 touch-press"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            </div>

            {audit && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-xl bg-plate border border-line">
                  <span className="font-mono text-[9.5px] uppercase text-ink-muted block">Logins 24h</span>
                  <span className="font-mono text-base font-bold text-moss tabular">{stats24.loginSuccess || 0}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-plate border border-line">
                  <span className="font-mono text-[9.5px] uppercase text-ink-muted block">Fallos / Bloqueos</span>
                  <span className={`font-mono text-base font-bold tabular ${(stats24.loginFailed || 0) + (stats24.loginLocked || 0) > 0 ? 'text-ochre' : 'text-ink'}`}>
                    {(stats24.loginFailed || 0) + (stats24.loginLocked || 0)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-plate border border-line">
                  <span className="font-mono text-[9.5px] uppercase text-ink-muted block">Accesos Denegados</span>
                  <span className={`font-mono text-base font-bold tabular ${(stats24.authDenied || 0) > 0 ? 'text-signal' : 'text-ink'}`}>
                    {stats24.authDenied || 0}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-plate border border-line">
                  <span className="font-mono text-[9.5px] uppercase text-ink-muted block">Mutaciones / IA</span>
                  <span className="font-mono text-base font-bold text-cobalt tabular">
                    {(stats24.mutations || 0) + (stats24.aiMutations || 0)}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-1">
              {(audit?.checklist || []).map((item) => (
                <div key={item.id} className="p-3 rounded-2xl bg-plate border border-line flex items-start gap-2.5">
                  {item.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-moss flex-shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-signal flex-shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink break-words">{item.title}</p>
                    <p className="text-[11px] text-ink-muted mt-0.5 break-words">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PESTAÑA 2: LOGS DE AUDITORÍA */}
        {tab === 'logs' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Activity className="w-3.5 h-3.5 text-ochre" />
                <span className="font-mono text-[11px]">{audit?.stats?.logFilePath || 'data/logs/security.jsonl'}</span>
              </div>
              <button
                type="button"
                onClick={loadAudit}
                disabled={loading}
                className="min-h-[38px] px-3 rounded-xl bg-recessed border border-line text-xs font-semibold text-ink flex items-center gap-1.5 touch-press"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refrescar</span>
              </button>
            </div>

            <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
              {(audit?.events || []).length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-6">Sin eventos registrados todavía.</p>
              ) : (
                audit.events.map((ev) => {
                  const tone =
                    ev.level === 'critical' || ev.level === 'error'
                      ? 'bg-signal-soft text-signal border-signal/30'
                      : ev.level === 'warn'
                        ? 'bg-ochre-soft text-ochre border-ochre/30'
                        : 'bg-moss-soft text-moss border-moss/30';
                  return (
                    <div key={ev.id} className="p-2.5 rounded-xl bg-plate border border-line space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${tone}`}>
                          {ev.event}
                        </span>
                        <span className="font-mono text-[10px] text-ink-muted tabular">
                          {new Date(ev.timestamp).toLocaleString('es-ES')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary flex-wrap">
                        <span>
                          Usuario: <strong className="text-ink">{ev.user}</strong> · IP: <span className="font-mono">{ev.ip}</span>
                        </span>
                        {ev.path && (
                          <span className="font-mono text-[10.5px] text-ink-muted break-all">
                            {ev.method} {ev.path} {ev.status ? `(${ev.status})` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* PESTAÑA 3: CUENTA, FACE ID Y CAMBIO DE CONTRASEÑA */}
        {tab === 'account' && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            <div className="p-3.5 rounded-2xl bg-recessed border border-line flex items-center justify-between gap-3 flex-wrap">
              <div>
                <span className="font-mono text-[10px] uppercase text-ink-muted block">Usuario conectado</span>
                <p className="text-sm font-bold text-ink">{authUser?.displayName || authUser?.username}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[42px] px-3.5 rounded-xl bg-signal-soft text-signal border border-signal/35 font-semibold text-xs flex items-center gap-1.5 touch-press"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>

            {/* BLOQUE FACE ID / PASSKEYS */}
            <div className="p-4 rounded-2xl bg-plate border border-line space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-bold text-ink">
                  <ScanFace className="w-4 h-4 text-moss" />
                  <span>Face ID / Passkeys ({passkeys.length})</span>
                </div>

                {webauthnSupported && (
                  <button
                    type="button"
                    disabled={registeringPasskey}
                    onClick={handleRegisterFaceId}
                    className="min-h-[40px] px-3.5 rounded-xl bg-moss text-[#FAF8F3] hover:opacity-95 disabled:opacity-50 font-semibold text-xs flex items-center gap-1.5 touch-press"
                  >
                    {registeringPasskey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{registeringPasskey ? 'Activando...' : 'Activar Face ID aquí'}</span>
                  </button>
                )}
              </div>

              {!webauthnSupported && (
                <p className="text-[11px] text-ochre">
                  Face ID requiere abrir Hogar OS por HTTPS (tu dominio de Render) o localhost compatible con WebAuthn.
                </p>
              )}

              {passkeys.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Aún no hay dispositivos Face ID vinculados a tu perfil. Actívalo aquí en 1 toque para entrar sin contraseña desde tu iPhone.
                </p>
              ) : (
                <div className="space-y-2">
                  {passkeys.map((pk) => (
                    <div key={pk.id} className="p-2.5 rounded-xl bg-recessed border border-line flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink break-words">{pk.label}</p>
                        <p className="font-mono text-[10px] text-ink-muted mt-0.5">
                          Creado: {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString('es-ES') : '—'}
                          {pk.backedUp ? ' · Llavero iCloud' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePasskey(pk)}
                        className="min-w-[38px] min-h-[38px] rounded-xl bg-plate hover:bg-signal-soft border border-line text-ink-muted hover:text-signal flex items-center justify-center touch-press"
                        aria-label={`Desvincular ${pk.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOQUE CAMBIO DE CONTRASEÑA */}
            <form onSubmit={handleChangePassword} className="p-4 rounded-2xl bg-plate border border-line space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Lock className="w-4 h-4 text-ochre" />
                <span>Cambiar contraseña de {authUser?.displayName || authUser?.username}</span>
              </div>

              <div className="space-y-2">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Contraseña actual"
                  autoComplete="current-password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-recessed border border-line text-sm text-ink focus:outline-none focus:border-line-strong"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nueva contraseña (mínimo 8 caracteres)"
                  autoComplete="new-password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-recessed border border-line text-sm text-ink focus:outline-none focus:border-line-strong"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirmar nueva contraseña"
                  autoComplete="new-password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-recessed border border-line text-sm text-ink focus:outline-none focus:border-line-strong"
                />
              </div>

              <button
                type="submit"
                disabled={savingPw}
                className="w-full min-h-[46px] rounded-xl bg-ink text-plate font-semibold text-xs flex items-center justify-center gap-2 touch-press disabled:opacity-50"
              >
                {savingPw ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{savingPw ? 'Guardando...' : 'Actualizar contraseña'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </Modal>
  );
}
