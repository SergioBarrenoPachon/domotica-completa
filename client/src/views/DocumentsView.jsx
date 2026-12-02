import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Camera,
  FileText,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Search,
  Trash2,
  Eye,
  ExternalLink,
  Download,
  Building2,
  FileWarning
} from 'lucide-react';
import { motion } from 'framer-motion';
import Modal from '../components/Modal';
import { notify, confirmDialog } from '../components/feedback/feedback';
import { getLocalISODate } from '../utils/format';

const CATEGORIES = [
  { id: 'all', label: 'Todos' },
  { id: 'Electrodomésticos', label: 'Electrodomésticos' },
  { id: 'Seguros', label: 'Seguros' },
  { id: 'Contratos/Suministros', label: 'Contratos' },
  { id: 'Vehículos', label: 'Vehículos' },
  { id: 'Garantías', label: 'Garantías' },
  { id: 'Facturas', label: 'Facturas' }
];

function isImageDoc(doc) {
  if (!doc) return false;
  if (doc.fileType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|heic|heif)$/i.test(doc.fileUrl || doc.fileName || '');
}

function DocumentsView({ api, onRefreshDashboard, refreshKey }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'critical' | 'warning' | 'ok'
  const [searchQuery, setSearchQuery] = useState('');

  const [newDocModal, setNewDocModal] = useState(false);
  const [viewerModal, setViewerModal] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  const [docForm, setDocForm] = useState({
    title: '',
    category: 'Electrodomésticos',
    issuer: '',
    modelOrPolicy: '',
    purchaseDate: getLocalISODate(),
    warrantyExpiryDate: '',
    notes: '',
    tags: ''
  });
  const [selectedFile, setSelectedFile] = useState(null);

  const loadDocuments = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getDocuments();
      setDocuments(data || []);
    } catch (err) {
      notify.error(err.message || 'Error cargando documentos');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments, refreshKey]);

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!docForm.title.trim()) return;

    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append('title', docForm.title.trim());
      formData.append('category', docForm.category);
      formData.append('issuer', docForm.issuer);
      formData.append('modelOrPolicy', docForm.modelOrPolicy);
      formData.append('purchaseDate', docForm.purchaseDate);
      if (docForm.warrantyExpiryDate) {
        formData.append('warrantyExpiryDate', docForm.warrantyExpiryDate);
      }
      formData.append('notes', docForm.notes);
      formData.append('tags', docForm.tags);
      if (selectedFile) {
        formData.append('file', selectedFile);
      }

      await api.uploadDocument(formData);
      notify.success('Documento archivado correctamente');
      setNewDocModal(false);
      setDocForm({
        title: '',
        category: 'Electrodomésticos',
        issuer: '',
        modelOrPolicy: '',
        purchaseDate: getLocalISODate(),
        warrantyExpiryDate: '',
        notes: '',
        tags: ''
      });
      setSelectedFile(null);
      loadDocuments();
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'Error subiendo documento');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (doc) => {
    const ok = await confirmDialog({
      title: 'Eliminar documento',
      message: `¿Eliminar «${doc.title}» y su archivo digitalizado?`,
      confirmText: 'Eliminar',
      danger: true
    });
    if (!ok) return;

    try {
      await api.deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      if (viewerModal?.id === doc.id) setViewerModal(null);
      notify.info('Documento eliminado');
      onRefreshDashboard?.();
    } catch (err) {
      notify.error(err.message || 'No se pudo eliminar el documento');
    }
  };

  const counts = useMemo(() => {
    const critical = documents.filter((d) => d.status === 'critical' || d.status === 'expired').length;
    const warning = documents.filter((d) => d.status === 'warning').length;
    const ok = documents.filter((d) => d.status === 'ok').length;
    return { critical, warning, ok };
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesCat = activeCategory === 'all' || doc.category === activeCategory;
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'critical' && (doc.status === 'critical' || doc.status === 'expired')) ||
        doc.status === statusFilter;
      const matchesSearch =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        (doc.issuer && doc.issuer.toLowerCase().includes(q)) ||
        (doc.modelOrPolicy && doc.modelOrPolicy.toLowerCase().includes(q));
      return matchesCat && matchesStatus && matchesSearch;
    });
  }, [documents, activeCategory, statusFilter, searchQuery]);

  const toggleStatusFilter = (target) => {
    setStatusFilter((prev) => (prev === target ? 'all' : target));
  };

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-muted">
            Módulo 05 · Pólizas y Garantías
          </span>
          <h2 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight mt-0.5">
            Archivo del Hogar
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setNewDocModal(true)}
          className="min-h-touch px-5 rounded-xl bg-ink text-plate hover:opacity-90 font-semibold text-sm flex items-center justify-center gap-2 touch-press"
        >
          <Camera className="w-4 h-4" />
          <span>Digitalizar Documento</span>
        </button>
      </div>

      {/* 1. SEMÁFORO INTERACTIVO (FILTRA AL TOCAR) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { id: 'critical', count: counts.critical, label: 'Urgentes / Vencidos (<30d)', icon: ShieldAlert, tone: 'signal' },
          { id: 'warning', count: counts.warning, label: 'Próximos (<90d)', icon: AlertTriangle, tone: 'ochre' },
          { id: 'ok', count: counts.ok, label: 'Vigentes', icon: CheckCircle2, tone: 'moss' }
        ].map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.id;
          const toneMap = {
            signal: active ? 'bg-signal text-[#FAF8F3] border-signal' : 'atelier-plate hover:border-signal/50',
            ochre: active ? 'bg-ochre text-[#FAF8F3] border-ochre' : 'atelier-plate hover:border-ochre/50',
            moss: active ? 'bg-moss text-[#FAF8F3] border-moss' : 'atelier-plate hover:border-moss/50'
          };
          const iconBg = {
            signal: active ? 'bg-white/20 text-[#FAF8F3]' : 'bg-signal-soft text-signal',
            ochre: active ? 'bg-white/20 text-[#FAF8F3]' : 'bg-ochre-soft text-ochre',
            moss: active ? 'bg-white/20 text-[#FAF8F3]' : 'bg-moss-soft text-moss'
          };

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => toggleStatusFilter(card.id)}
              className={`min-h-[76px] p-4 rounded-2xl border flex items-center gap-3.5 text-left transition-all touch-press ${toneMap[card.tone]}`}
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBg[card.tone]}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <span className="font-mono text-2xl font-bold tabular block leading-none">{card.count}</span>
                <span className={`text-xs mt-1 block ${active ? 'opacity-90 font-medium' : 'text-ink-muted'}`}>
                  {card.label}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. BÚSQUEDA Y CATEGORÍAS */}
      <div className="atelier-plate p-4 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative lg:w-80">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar marca, modelo o póliza..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl atelier-input text-sm"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex-shrink-0 border transition-colors touch-press ${
                  active
                    ? 'bg-ink text-plate border-ink'
                    : 'bg-recessed text-ink-secondary border-line hover:text-ink'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. GRID DE ARCHIVOS */}
      {loading && documents.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 rounded-3xl bg-plate border border-line" />
          ))}
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="atelier-plate p-10 rounded-[24px] text-center space-y-2">
          <FileText className="w-10 h-10 text-ink-muted mx-auto" />
          <h3 className="font-editorial text-2xl text-ink">Sin documentos con estos filtros</h3>
          <p className="text-xs sm:text-sm text-ink-muted">
            Prueba a limpiar el filtro de estado o digitaliza un nuevo documento.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => {
            const isCritical = doc.status === 'critical' || doc.status === 'expired';
            const isWarning = doc.status === 'warning';

            return (
              <motion.div
                key={doc.id}
                layout
                className={`atelier-plate p-5 rounded-[22px] flex flex-col justify-between gap-4 ${
                  isCritical ? 'border-signal/45' : isWarning ? 'border-ochre/45' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-md bg-recessed text-ink-secondary border border-line">
                      {doc.category}
                    </span>

                    {isCritical ? (
                      <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-signal-soft text-signal flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" />
                        {doc.daysRemaining <= 0 ? 'Vencido' : `${doc.daysRemaining} d`}
                      </span>
                    ) : isWarning ? (
                      <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-ochre-soft text-ochre flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {doc.daysRemaining} d
                      </span>
                    ) : (
                      <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-moss-soft text-moss">
                        Vigente
                      </span>
                    )}
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-ink mt-2.5 line-clamp-1">
                    {doc.title}
                  </h3>

                  {doc.issuer && (
                    <p className="text-xs text-ink-muted flex items-center gap-1.5 truncate mt-1">
                      <Building2 className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">
                        {doc.issuer}
                        {doc.modelOrPolicy ? ` · ${doc.modelOrPolicy}` : ''}
                      </span>
                    </p>
                  )}

                  {doc.notes && (
                    <p className="text-xs text-ink-secondary mt-2 line-clamp-2 leading-relaxed">
                      {doc.notes}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-line space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Emisión / Compra</span>
                    <span className="font-mono font-semibold text-ink tabular">{doc.purchaseDate || '—'}</span>
                  </div>
                  {doc.warrantyExpiryDate && (
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Vencimiento</span>
                      <span className={`font-mono font-bold tabular ${isCritical ? 'text-signal' : isWarning ? 'text-ochre' : 'text-moss'}`}>
                        {doc.warrantyExpiryDate}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setViewerModal(doc)}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-recessed hover:bg-elevated border border-line text-ink font-semibold text-xs flex items-center justify-center gap-2 touch-press"
                  >
                    <Eye className="w-4 h-4 text-plum" />
                    <span>Ver Ficha</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    className="min-w-[44px] min-h-[44px] rounded-xl text-ink-muted hover:text-signal hover:bg-signal-soft flex items-center justify-center touch-press"
                    aria-label={`Eliminar ${doc.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* MODAL: DIGITALIZAR DOCUMENTO */}
      <Modal
        isOpen={newDocModal}
        onClose={() => setNewDocModal(false)}
        title="Digitalizar Documento"
        subtitle="Factura, garantía o póliza (PDF, JPG, PNG, WEBP — máx. 15 MB)"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Título *</label>
            <input
              type="text"
              required
              placeholder="Ej: Garantía Lavavajillas Balay, Seguro Hogar..."
              value={docForm.title}
              onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Categoría</label>
              <select
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              >
                {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Emisor / Tienda</label>
              <input
                type="text"
                placeholder="Mapfre, Amazon, MediaMarkt..."
                value={docForm.issuer}
                onChange={(e) => setDocForm({ ...docForm, issuer: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Nº Póliza / Modelo</label>
              <input
                type="text"
                placeholder="POL-88912"
                value={docForm.modelOrPolicy}
                onChange={(e) => setDocForm({ ...docForm, modelOrPolicy: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Fecha de compra</label>
              <input
                type="date"
                value={docForm.purchaseDate}
                onChange={(e) => setDocForm({ ...docForm, purchaseDate: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ochre mb-1">
              Fecha de vencimiento / fin de garantía
            </label>
            <input
              type="date"
              value={docForm.warrantyExpiryDate}
              onChange={(e) => setDocForm({ ...docForm, warrantyExpiryDate: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl atelier-input text-sm font-mono"
            />
          </div>

          <label className="block p-5 rounded-2xl bg-recessed border border-dashed border-line-strong text-center cursor-pointer hover:border-signal transition-colors">
            <Camera className="w-7 h-7 text-plum mx-auto mb-1.5" />
            <span className="text-xs font-bold text-ink block">
              {selectedFile ? selectedFile.name : 'Toca para fotografiar o seleccionar PDF/Imagen'}
            </span>
            <span className="font-mono text-[10.5px] text-ink-muted block mt-0.5">
              PDF · JPG · PNG · WEBP (hasta 15 MB)
            </span>
            <input
              type="file"
              accept=".pdf,image/jpeg,image/png,image/webp,image/heic"
              capture="environment"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Notas</label>
            <textarea
              rows={2}
              placeholder="Coberturas, teléfono de asistencia..."
              value={docForm.notes}
              onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl atelier-input text-sm"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setNewDocModal(false)}
              className="min-h-touch px-4 rounded-xl bg-recessed text-ink-secondary font-semibold text-sm touch-press"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isUploading}
              className="min-h-touch px-6 rounded-xl bg-ink text-plate font-semibold text-sm touch-press disabled:opacity-50"
            >
              {isUploading ? 'Subiendo...' : 'Guardar documento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: VISOR REAL DE DOCUMENTO (Imagen nativa vs PDF vs sin adjunto) */}
      <Modal
        isOpen={Boolean(viewerModal)}
        onClose={() => setViewerModal(null)}
        title={viewerModal?.title || 'Documento'}
        subtitle={`${viewerModal?.category || ''}${viewerModal?.issuer ? ` · ${viewerModal.issuer}` : ''}`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-recessed border border-line grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-ink-muted block">Emisor</span>
              <span className="font-bold text-ink">{viewerModal?.issuer || '—'}</span>
            </div>
            <div>
              <span className="text-ink-muted block">Póliza / Modelo</span>
              <span className="font-bold text-ink">{viewerModal?.modelOrPolicy || '—'}</span>
            </div>
            <div>
              <span className="text-ink-muted block">Compra</span>
              <span className="font-mono font-bold text-ink tabular">{viewerModal?.purchaseDate || '—'}</span>
            </div>
            <div>
              <span className="text-ink-muted block">Vencimiento</span>
              <span className="font-mono font-bold text-ochre tabular">{viewerModal?.warrantyExpiryDate || '—'}</span>
            </div>
            {viewerModal?.notes && (
              <p className="col-span-full pt-2 border-t border-line text-ink-secondary">
                {viewerModal.notes}
              </p>
            )}
          </div>

          <div className="w-full min-h-[260px] max-h-[420px] rounded-2xl bg-recessed border border-line overflow-hidden flex items-center justify-center">
            {viewerModal?.fileUrl ? (
              isImageDoc(viewerModal) ? (
                <img
                  src={viewerModal.fileUrl}
                  alt={viewerModal.title}
                  className="max-h-[420px] w-auto object-contain"
                />
              ) : (
                <iframe
                  src={viewerModal.fileUrl}
                  title={viewerModal.title}
                  className="w-full h-[380px] border-0"
                />
              )
            ) : (
              <div className="p-8 text-center space-y-2">
                <FileWarning className="w-8 h-8 text-ink-muted mx-auto" />
                <p className="text-sm font-semibold text-ink">Solo registro de metadatos</p>
                <p className="text-xs text-ink-muted">
                  Este elemento no tiene archivo PDF ni fotografía adjunta todavía.
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            {viewerModal?.fileUrl ? (
              <div className="flex items-center gap-2">
                <a
                  href={viewerModal.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl bg-recessed hover:bg-plate border border-line text-ink text-xs font-semibold inline-flex items-center gap-1.5 touch-press"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir aparte</span>
                </a>
                <a
                  href={viewerModal.fileUrl}
                  download={viewerModal.fileName || undefined}
                  className="min-h-[44px] px-4 rounded-xl bg-recessed hover:bg-plate border border-line text-ink text-xs font-semibold inline-flex items-center gap-1.5 touch-press"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </a>
              </div>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => setViewerModal(null)}
              className="min-h-[44px] px-5 rounded-xl bg-ink text-plate font-semibold text-xs sm:text-sm touch-press"
            >
              Cerrar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default React.memo(DocumentsView);
