import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Send,
  Paperclip,
  X,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Wrench,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Landmark,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
  Loader2
} from 'lucide-react';
import { notify } from '../components/feedback/feedback';
import { formatMoney, getLocalMonthKey } from '../utils/format';

const STORAGE_KEY = 'hogar_ai_chat_v1';
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

const QUICK_PROMPTS = [
  {
    id: 'forecast',
    label: 'Estimar próximos 3 meses',
    autoSend: true,
    prompt: 'Hazme una estimación detallada de mis ingresos, gastos fijos y gastos variables previstos para los próximos 3 meses y dime qué meses tienen mayor presión de liquidez.'
  },
  {
    id: 'summary',
    label: 'Resumen cuentas y pendientes',
    autoSend: true,
    prompt: 'Dame un resumen actual del saldo de todas mis cuentas y tarjetas, cuánto queda por cargar este mes y qué movimientos hay pendientes.'
  },
  {
    id: 'add_expense',
    label: 'Registrar gasto rápido',
    autoSend: false,
    prompt: 'Añade un gasto puntual de hoy en '
  },
  {
    id: 'rate_step',
    label: 'Nuevo tramo de nómina',
    autoSend: false,
    prompt: 'Genera un nuevo tramo salarial en la nómina de Sergio a partir de 2027-01 por importe de '
  },
  {
    id: 'mortgage',
    label: 'Simular hipoteca',
    autoSend: false,
    prompt: 'Simula una amortización anticipada de 5.000 € en nuestra hipoteca comparando reducir plazo frente a reducir cuota.'
  },
  {
    id: 'audit',
    label: 'Auditoría de ahorro',
    autoSend: true,
    prompt: 'Analiza mis gastos de este mes por grupos, categorías y tarjetas, dime dónde se va más dinero variable y propón mejoras de ahorro concretas.'
  }
];

const COMMAND_EXAMPLES = [
  '«Apunta 18,40 € en Mercadona hoy con la Prepago Santander»',
  '«Cambia el recibo del gimnasio solo este mes a 45 €»',
  '«Añade una subida de nómina para Sergio desde 2027-01 a 2.850 €»',
  '«Pasa 150 € de Cuenta Online Santander a Prepago Joven»',
  '«Adjunta la foto de un ticket o un PDF y pídele que lo registre»'
];

function createWelcomeMessage() {
  return {
    id: 'welcome-ai',
    role: 'model',
    text: 'Hola. Soy el asistente financiero de **Hogar OS** conectado en directo con tu base de datos y tus cuentas reales.\n\nPuedes pedirme que **añada o edite gastos e ingresos**, cree **nuevos tramos salariales o pagas extra**, estime tus **próximos meses**, ajuste saldos, registre traspasos entre cuentas o analice tickets y PDFs adjuntos.',
    actionsPerformed: [],
    dataMutated: false,
    timestamp: new Date().toISOString()
  };
}

function renderInlineMarkdown(text) {
  if (!text) return null;
  const tokens = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-bold text-ink">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded-md bg-recessed border border-line font-mono text-[12px] text-ink">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx} className="italic">{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SimpleMarkdown({ text }) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Bloques de código
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={`code-${i}`} className="p-3 rounded-xl bg-recessed border border-line font-mono text-xs overflow-x-auto my-2 text-ink">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Tablas simples tipo Markdown (| col | col |)
    if (line.trim().startsWith('|') && line.includes('|', 1)) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parsedRows = tableLines
        .filter((row) => !/^\|[\s:-|]+\|$/.test(row))
        .map((row) => row.split('|').slice(1, -1).map((c) => c.trim()));
      if (parsedRows.length > 0) {
        const [header, ...body] = parsedRows;
        blocks.push(
          <div key={`tbl-${i}`} className="my-2.5 overflow-x-auto rounded-xl border border-line bg-recessed/40">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-recessed">
                  {header.map((cell, ci) => (
                    <th key={ci} className="px-2.5 py-2 font-mono text-[10.5px] uppercase tracking-wider text-ink-muted whitespace-nowrap">
                      {renderInlineMarkdown(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {body.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2.5 py-2 text-ink tabular align-top">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Separadores
    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="border-line my-2.5" />);
      i++;
      continue;
    }

    // Títulos ### / ## / #
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <p
          key={`h-${i}`}
          className={`font-semibold text-ink mt-2.5 mb-1 break-words ${
            level === 1 ? 'text-base' : level === 2 ? 'text-sm' : 'text-[13px]'
          }`}
        >
          {renderInlineMarkdown(headingMatch[2])}
        </p>
      );
      i++;
      continue;
    }

    // Listas con viñeta (- / *)
    if (/^\s*[-*•]\s+/.test(line)) {
      const listItems = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1 my-1.5 pl-4 list-disc marker:text-ochre">
          {listItems.map((item, idx) => (
            <li key={idx} className="break-words leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Listas numeradas
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const listItems = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="space-y-1 my-1.5 pl-4 list-decimal marker:text-ink-muted marker:font-mono marker:text-xs">
          {listItems.map((item, idx) => (
            <li key={idx} className="break-words leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Línea vacía
    if (!line.trim()) {
      i++;
      continue;
    }

    // Párrafo normal
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed break-words my-1">
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }

  return <div className="text-sm text-ink space-y-0.5">{blocks}</div>;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        data: base64
      });
    };
    reader.onerror = () => reject(new Error(`No se pudo leer «${file.name}»`));
    reader.readAsDataURL(file);
  });
}

export default function AiAssistantView({ api, onNavigate, onDataMutated, refreshKey, dashboardSummary }) {
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    return [createWelcomeMessage()];
  });

  const [aiStatus, setAiStatus] = useState(null);
  const [monthFinance, setMonthFinance] = useState(null);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [expandedActions, setExpandedActions] = useState({});

  const currentMonth = useMemo(() => getLocalMonthKey(), []);
  const chatBottomRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [status, mData] = await Promise.all([
          api.getAiStatus().catch(() => null),
          api.getMonthFinance(currentMonth).catch(() => null)
        ]);
        if (!active) return;
        if (status) setAiStatus(status);
        if (mData) setMonthFinance(mData);
      } catch (_) {}
    })();
    return () => { active = false; };
  }, [api, currentMonth, refreshKey]);

  useEffect(() => {
    try {
      // Guardar historial sin incluir los binarios base64 grandes de adjuntos previos
      const compact = messages.slice(-30).map((m) => ({
        ...m,
        attachments: Array.isArray(m.attachments)
          ? m.attachments.map((a) => ({ name: a.name, mimeType: a.mimeType, size: a.size }))
          : undefined
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch (_) {}
  }, [messages]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  const handleNewChat = () => {
    const fresh = [createWelcomeMessage()];
    setMessages(fresh);
    setAttachments([]);
    setExpandedActions({});
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch (_) {}
    notify.info('Nueva conversación iniciada');
  };

  const handleFilePick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const accepted = [];
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        notify.warning(`«${file.name}» supera los 8 MB máximos`);
        continue;
      }
      if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
        notify.warning(`Formato no compatible en «${file.name}» (usa imagen o PDF)`);
        continue;
      }
      try {
        accepted.push(await readFileAsBase64(file));
      } catch (err) {
        notify.error(err.message);
      }
    }
    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted].slice(0, 3));
    }
  };

  const sendMessage = async (overrideText = null) => {
    const text = (overrideText !== null ? overrideText : input).trim();
    if ((!text && attachments.length === 0) || sending) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: text || 'Analiza el archivo adjunto y dime qué detectas.',
      attachments: attachments.length > 0 ? attachments : undefined,
      timestamp: new Date().toISOString()
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (overrideText === null) setInput('');
    setAttachments([]);
    setSending(true);

    try {
      // Enviar historial reciente (excluyendo bienvenida local y adjuntos antiguos sin base64)
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome-ai')
        .slice(-16)
        .map((m) => ({
          role: m.role,
          text: m.text,
          attachments: m.role === 'user' && Array.isArray(m.attachments)
            ? m.attachments.filter((a) => a.data && a.mimeType)
            : undefined
        }));

      const res = await api.sendAiChat({
        messages: apiMessages,
        currentMonth
      });

      const assistantMsg = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: res.reply,
        actionsPerformed: res.actionsPerformed || [],
        dataMutated: Boolean(res.dataMutated),
        model: res.model,
        timestamp: new Date().toISOString()
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (res.dataMutated) {
        notify.success('Cambios aplicados en Economía');
        onDataMutated?.();
      }
    } catch (err) {
      notify.error(err.message || 'No se pudo obtener respuesta de Gemini');
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          isError: true,
          text: `No pude completar la solicitud: **${err.message || 'Error de conexión con Gemini'}**.`,
          actionsPerformed: [],
          dataMutated: false,
          timestamp: new Date().toISOString()
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleQuickChip = (chip) => {
    if (chip.autoSend) {
      sendMessage(chip.prompt);
    } else {
      setInput(chip.prompt);
      textareaRef.current?.focus();
    }
  };

  const accounts = monthFinance?.accountsSummary || [];
  const totalLiquidity = monthFinance?.totalCashBalance ?? dashboardSummary?.finance?.totalCashBalance ?? 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. CABECERA EDITORIAL */}
      <div className="atelier-plate rounded-[24px] p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-moss-soft text-moss border border-moss/30 font-mono text-[10.5px] font-bold uppercase tracking-wider">
              <span className={`w-1.5 h-1.5 rounded-full ${aiStatus?.configured !== false ? 'bg-moss animate-pulse' : 'bg-signal'}`} />
              {aiStatus?.model || 'gemini-3.5-flash-lite'}
            </span>
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink-muted px-2.5 py-1 rounded-full bg-recessed border border-line">
              Mes activo · {currentMonth}
            </span>
            {aiStatus?.toolsCount && (
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-ochre px-2.5 py-1 rounded-full bg-ochre-soft border border-ochre/30">
                {aiStatus.toolsCount} tools conectadas
              </span>
            )}
          </div>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink leading-none tracking-tight">
            Asistente IA · Hogar OS
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted">
            Edita gastos, estima próximos meses, ajusta nóminas y tramos salariales o analiza tickets con Gemini 3.5 Flash Lite.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <button
            type="button"
            onClick={() => onNavigate?.('finance')}
            className="min-h-[44px] px-3.5 rounded-2xl bg-recessed hover:bg-elevated border border-line text-ink text-xs font-semibold flex items-center gap-1.5 touch-press whitespace-nowrap"
          >
            <Landmark className="w-4 h-4 text-ochre" />
            <span>Ir a Economía</span>
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            className="min-h-[44px] px-3.5 rounded-2xl bg-ink text-plate hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 touch-press whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Nueva charla</span>
          </button>
        </div>
      </div>

      {/* PANEL DE CONTEXTO PLEGABLE SOLO EN MÓVIL / TABLET VERTICAL */}
      <div className="lg:hidden atelier-plate rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setMobilePanelOpen((o) => !o)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left touch-press"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-moss flex-shrink-0" />
            <span className="text-xs font-semibold text-ink">Contexto en vivo · Liquidez</span>
            <span className="font-mono text-xs font-bold text-moss tabular whitespace-nowrap">
              {formatMoney(totalLiquidity)}€
            </span>
          </div>
          {mobilePanelOpen ? <ChevronUp className="w-4 h-4 text-ink-muted" /> : <ChevronDown className="w-4 h-4 text-ink-muted" />}
        </button>

        {mobilePanelOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-line space-y-3">
            {accounts.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {accounts.map((acc) => (
                  <div key={acc.id} className="p-2.5 rounded-xl bg-recessed border border-line flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink break-words">{acc.name}</p>
                      <p className="font-mono text-[10px] text-ink-muted">{acc.owner || 'Hogar'}</p>
                    </div>
                    <span className="font-mono text-xs font-bold text-ink tabular whitespace-nowrap">
                      {formatMoney(acc.balance)}€
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">Ejemplos rápidos</p>
              {COMMAND_EXAMPLES.map((ex, idx) => (
                <p key={idx} className="text-xs text-ink-secondary">{ex}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. GRID PRINCIPAL CHAT + PANEL LATERAL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* COLUMNA PRINCIPAL DEL CHAT */}
        <div className="lg:col-span-8 atelier-plate rounded-[24px] overflow-hidden flex flex-col">
          {/* Acciones rápidas táctiles */}
          <div className="p-3 sm:p-4 border-b border-line bg-recessed/50">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block mb-2">
              Acciones rápidas táctiles
            </span>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  disabled={sending}
                  onClick={() => handleQuickChip(chip)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-plate hover:bg-elevated border border-line hover:border-line-strong text-xs font-semibold text-ink whitespace-nowrap flex items-center gap-1.5 touch-press disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-ochre flex-shrink-0" />
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Hilo de mensajes */}
          <div className="p-3.5 sm:p-5 space-y-4 max-h-[58vh] lg:max-h-[62vh] overflow-y-auto">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const actions = msg.actionsPerformed || [];
              const isActionsExpanded = Boolean(expandedActions[msg.id]);

              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[94%] sm:max-w-[86%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-ink text-plate rounded-br-md'
                        : msg.isError
                          ? 'bg-signal-soft border border-signal/35 text-ink rounded-bl-md'
                          : 'bg-recessed border border-line text-ink rounded-bl-md'
                    }`}
                  >
                    {isUser ? (
                      <div className="space-y-2">
                        <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                        {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.attachments.map((att, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-plate/15 text-[11px] font-mono"
                              >
                                {att.mimeType?.startsWith('image/') ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                                <span className="max-w-[160px] truncate">{att.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <SimpleMarkdown text={msg.text} />
                    )}
                  </div>

                  {/* Tarjeta de auditoría de herramientas ejecutadas */}
                  {!isUser && actions.length > 0 && (
                    <div className="mt-2 max-w-[94%] sm:max-w-[86%] w-full rounded-2xl bg-plate border border-line p-2.5 sm:p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setExpandedActions((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))}
                          className="flex items-center gap-1.5 text-left text-xs font-semibold text-ink-secondary hover:text-ink touch-press"
                        >
                          <Wrench className="w-3.5 h-3.5 text-ochre flex-shrink-0" />
                          <span>
                            {actions.length} {actions.length === 1 ? 'operación ejecutada' : 'operaciones ejecutadas'}
                          </span>
                          {isActionsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {msg.dataMutated && (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('finance')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-moss-soft text-moss border border-moss/30 font-mono text-[10.5px] font-bold hover:opacity-90 touch-press"
                          >
                            <span>Ver en Economía</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {actions.map((act, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border ${
                              act.status === 'error'
                                ? 'bg-signal-soft text-signal border-signal/30'
                                : act.mutated
                                  ? 'bg-moss-soft text-moss border-moss/30 font-semibold'
                                  : 'bg-recessed text-ink-secondary border-line'
                            }`}
                          >
                            {act.status === 'error' ? (
                              <AlertCircle className="w-3 h-3 flex-shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3 flex-shrink-0" />
                            )}
                            <span className="break-words">{act.summary}</span>
                          </span>
                        ))}
                      </div>

                      {isActionsExpanded && (
                        <div className="pt-2 border-t border-line space-y-1.5">
                          {actions.map((act, idx) => (
                            <div key={idx} className="p-2 rounded-xl bg-recessed/70 border border-line font-mono text-[11px] text-ink-secondary overflow-x-auto">
                              <span className="font-bold text-ink">{act.tool}</span>
                              <span className="text-ink-muted ml-2">{JSON.stringify(act.args || {})}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-md bg-recessed border border-line px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-ink-secondary">
                  <Loader2 className="w-4 h-4 text-ochre animate-spin flex-shrink-0" />
                  <span>Pensando y consultando tus datos con Gemini 3.5 Flash Lite...</span>
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Compositor táctil */}
          <div className="p-3 sm:p-4 border-t border-line bg-plate space-y-2.5">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-recessed border border-line text-xs text-ink"
                  >
                    {att.mimeType.startsWith('image/') ? (
                      <ImageIcon className="w-3.5 h-3.5 text-cobalt flex-shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-signal flex-shrink-0" />
                    )}
                    <span className="max-w-[180px] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-0.5 rounded-md hover:bg-elevated text-ink-muted hover:text-ink"
                      aria-label={`Quitar ${att.name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                onChange={handleFilePick}
                className="hidden"
              />
              <button
                type="button"
                disabled={sending}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] min-w-[48px] rounded-2xl bg-recessed hover:bg-elevated border border-line flex items-center justify-center text-ink-secondary hover:text-ink touch-press flex-shrink-0 disabled:opacity-50"
                title="Adjuntar ticket (imagen) o nómina (PDF)"
                aria-label="Adjuntar archivo"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                disabled={sending}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Pide añadir un gasto, estimar próximos meses o crear un tramo salarial..."
                className="flex-1 min-h-[48px] max-h-[150px] px-3.5 py-3 rounded-2xl bg-recessed border border-line focus:border-line-strong focus:outline-none text-sm text-ink placeholder:text-ink-muted resize-none"
              />

              <button
                type="button"
                disabled={sending || (!input.trim() && attachments.length === 0)}
                onClick={() => sendMessage()}
                className="min-h-[48px] px-4 rounded-2xl bg-ink text-plate hover:opacity-90 disabled:opacity-40 font-semibold text-xs sm:text-sm flex items-center gap-1.5 touch-press flex-shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </div>
          </div>
        </div>

        {/* PANEL LATERAL DE CONTEXTO Y CAPACIDADES (Desktop / Tablet apaisada) */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4">
          {/* Liquidez en vivo */}
          <div className="atelier-plate rounded-[24px] p-5 space-y-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
                Liquidez Total en Vivo
              </span>
              <p className="font-mono text-2xl font-bold text-ink tabular whitespace-nowrap mt-1">
                {formatMoney(totalLiquidity)}€
              </p>
            </div>

            {accounts.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-line">
                {accounts.map((acc) => (
                  <div key={acc.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink break-words">{acc.name}</p>
                      <p className="font-mono text-[10px] text-ink-muted">{acc.owner || 'Hogar'}</p>
                    </div>
                    <span className="font-mono font-bold text-ink tabular whitespace-nowrap">
                      {formatMoney(acc.balance)}€
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Capacidades conectadas */}
          <div className="atelier-plate rounded-[24px] p-5 space-y-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
              Herramientas Activas
            </span>
            <div className="space-y-2">
              {(aiStatus?.capabilities || []).map((cap) => (
                <div key={cap.id} className="flex items-start gap-2 text-xs text-ink-secondary">
                  <CheckCircle2 className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cap.readOnly ? 'text-cobalt' : 'text-moss'}`} />
                  <span>{cap.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ejemplos */}
          <div className="atelier-plate rounded-[24px] p-5 space-y-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted block">
              Qué puedes pedirle
            </span>
            <div className="space-y-2">
              {COMMAND_EXAMPLES.map((ex, idx) => (
                <p key={idx} className="text-xs text-ink-secondary leading-relaxed">
                  {ex}
                </p>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
