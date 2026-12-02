/**
 * Utilidades compartidas de formato numérico, divisas y fechas locales.
 * Fuente única de verdad para evitar duplicaciones e inconsistencias de redondeo.
 */

export function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function parseEuro(val, fallback = 0) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return Number.isNaN(val) ? fallback : round2(val);
  let str = String(val).trim().replace(/\s+/g, '').replace('€', '').trim();
  if (str.includes('.') && str.includes(',')) {
    if (str.lastIndexOf('.') < str.lastIndexOf(',')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  const num = parseFloat(str);
  return Number.isNaN(num) ? fallback : round2(num);
}

export function formatMoney(val) {
  const num = parseEuro(val, 0);
  return num.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatCompactMoney(val) {
  const num = parseEuro(val, 0);
  if (Number.isInteger(num)) {
    return num.toLocaleString('es-ES', { maximumFractionDigits: 0 });
  }
  return num.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function getLocalISODate(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalMonthKey(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatRelativeSync(timestamp) {
  if (!timestamp) return 'Sin sincronizar';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 15) return 'Ahora mismo';
  if (diffSec < 60) return `Hace ${diffSec} s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  return `Hace ${diffHr} h`;
}
