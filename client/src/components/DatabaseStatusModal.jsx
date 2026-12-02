import React, { useState, useEffect } from 'react';
import {
  Database,
  ShieldCheck,
  Download,
  RefreshCw,
  Check,
  FolderArchive,
  HardDrive,
  Smartphone,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import Modal from './Modal';
import { api } from '../services/api';
import { notify } from './feedback/feedback';

export default function DatabaseStatusModal({ isOpen, onClose, onOpenShortcuts }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadStatus();
    }
  }, [isOpen]);

  const loadStatus = async () => {
    try {
      setLoading(true);
      const data = await api.getDatabaseStatus();
      setStatus(data);
    } catch (err) {
      notify.error(err.message || 'No se pudo consultar el estado de la base de datos');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateBackup = async () => {
    try {
      setBackingUp(true);
      await api.createDatabaseBackup();
      setBackupSuccess(true);
      notify.success('Copia de seguridad guardada en disco');
      setTimeout(() => setBackupSuccess(false), 3500);
      loadStatus();
    } catch (err) {
      notify.error('Error creando respaldo: ' + err.message);
    } finally {
      setBackingUp(false);
    }
  };

  if (!isOpen) return null;

  const pgConnected = Boolean(status?.postgres?.connected);
  const sizeKb = status?.sizeBytes ? `${(status.sizeBytes / 1024).toFixed(1)} KB` : '—';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Sistema y Persistencia"
      subtitle="Estado en vivo del almacenamiento, réplica Neon PostgreSQL y copias de seguridad"
      maxWidth="max-w-xl"
    >
      {loading && !status ? (
        <div className="py-10 text-center space-y-2 text-ink-muted">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-signal" />
          <p className="text-xs font-mono uppercase tracking-wider">Consultando estado...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Estado de conexión */}
          <div
            className={`p-4 rounded-2xl border flex items-start gap-3.5 ${
              pgConnected
                ? 'bg-moss-soft border-moss/35'
                : 'bg-ochre-soft border-ochre/35'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                pgConnected ? 'bg-moss text-[#FAF8F3]' : 'bg-ochre text-[#FAF8F3]'
              }`}
            >
              {pgConnected ? <ShieldCheck className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-ink">
                  {pgConnected ? 'Neon PostgreSQL + Réplica Local' : 'Modo Almacenamiento Local JSON'}
                </h4>
                {pgConnected && (
                  <span className="font-mono text-[11px] font-bold text-moss tabular">
                    {status.postgres.latencyMs || 0} ms
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                {pgConnected
                  ? 'Escrituras atómicas locales y sincronización serializada en nube para acceso multidispositivo.'
                  : 'Los cambios se guardan de forma segura en disco local. Configura DATABASE_URL para sincronización en la nube.'}
              </p>
            </div>
          </div>

          {/* Inventario de registros reales */}
          <div className="p-4 rounded-2xl bg-recessed border border-line space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-muted flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" />
                Registros Activos
              </span>
              <span className="font-mono text-[11px] text-ink-muted tabular">
                Disco: {sizeKb} · {status?.backupsCount || 0} backups
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: 'Movimientos', value: status?.counts?.transactions || 0 },
                { label: 'Préstamos', value: status?.counts?.loans || 0 },
                { label: 'Despensa', value: status?.counts?.pantryItems || 0 },
                { label: 'Documentos', value: status?.counts?.documents || 0 }
              ].map((m) => (
                <div key={m.label} className="p-3 rounded-xl bg-plate border border-line text-center">
                  <span className="font-mono text-xl font-bold text-ink tabular block">{m.value}</span>
                  <span className="text-[11px] text-ink-muted">{m.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Acciones de respaldo y exportación sanitizada */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={backingUp}
              onClick={handleCreateBackup}
              className="min-h-touch px-4 py-3 rounded-xl bg-plate hover:bg-elevated border border-line-strong text-ink font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press disabled:opacity-50"
            >
              {backingUp ? (
                <RefreshCw className="w-4 h-4 animate-spin text-signal" />
              ) : backupSuccess ? (
                <Check className="w-4 h-4 text-moss" />
              ) : (
                <FolderArchive className="w-4 h-4 text-ochre" />
              )}
              <span>{backupSuccess ? 'Respaldo creado' : 'Crear copia en servidor'}</span>
            </button>

            <a
              href={api.getDatabaseExportUrl()}
              download
              className="min-h-touch px-4 py-3 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 touch-press"
            >
              <Download className="w-4 h-4" />
              <span>Exportar JSON seguro</span>
            </a>
          </div>

          {/* Enlace único hacia Atajos de Apple (sin duplicar la pantalla aquí) */}
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="w-full min-h-touch px-4 py-3.5 rounded-2xl bg-plate hover:bg-elevated border border-line hover:border-line-strong flex items-center justify-between gap-3 text-left transition-colors touch-press"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-cobalt-soft text-cobalt flex items-center justify-center flex-shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-ink">Atajos de Apple & Webhook iOS</p>
                  <p className="text-[11px] text-ink-muted truncate">
                    Configuración unificada en Economía → Gastos → Atajos iOS
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-ink-muted flex-shrink-0" />
            </button>
          )}

          {/* Meta de archivo */}
          <div className="flex items-center justify-between pt-2 border-t border-line text-[11px] text-ink-muted font-mono">
            <span className="flex items-center gap-1.5 truncate">
              <HardDrive className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{status?.storageType || 'Local'}</span>
            </span>
            <button
              type="button"
              onClick={loadStatus}
              className="text-ink-secondary hover:text-ink font-sans font-semibold flex items-center gap-1 flex-shrink-0 ml-2"
            >
              <RefreshCw className="w-3 h-3" />
              Actualizar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
