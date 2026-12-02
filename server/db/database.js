import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { initialSeedData } from './seedData.js';
import { pgService } from './postgres.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'domotica_db.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const UPLOADS_DIR = path.join(__dirname, '../../uploads');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function parseEuroAmount(val, fallback = 0) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : Math.round(val * 100) / 100;
  let str = String(val).trim().replace('€', '').trim();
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
  return isNaN(num) ? fallback : Math.round(num * 100) / 100;
}

export function getLocalISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalMonthKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getLastBusinessDay(year, month) {
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const lastDayObj = new Date(y, m, 0);
  let d = lastDayObj.getDate();
  const dayOfWeek = lastDayObj.getDay(); // 0 = Sunday, 6 = Saturday
  if (dayOfWeek === 0) {
    d -= 2; // Domingo -> Viernes
  } else if (dayOfWeek === 6) {
    d -= 1; // Sábado -> Viernes
  }
  return d;
}

export const DEFAULT_ACCOUNTS = [
  {
    id: 'acc-sabadell',
    name: 'Banco Sabadell',
    bank: 'Banco Sabadell',
    owner: 'Irene y Sergio',
    type: 'corriente',
    tag: 'Nóminas, Hipoteca & Recibos',
    iban: 'ES03 0081 5131 4500 0191 8593',
    color: '#0084C9',
    icon: 'Landmark',
    balance: 7114.45,
    isDefault: true,
    cards: [
      { id: 'card-sab-sergio', name: 'Débito Sabadell Sergio', last4: '7010', owner: 'Sergio', type: 'debito', isApplePay: true },
      { id: 'card-sab-irene', name: 'Débito Sabadell Irene', last4: '6010', owner: 'Irene', type: 'debito', isApplePay: false }
    ]
  },
  {
    id: 'acc-santander',
    name: 'Cuenta Online Santander',
    bank: 'Banco Santander',
    owner: 'Sergio',
    type: 'corriente',
    tag: 'Bizum & Cuenta Diaria Sergio',
    iban: 'ES52 0049 5886 4929 1001 9058',
    color: '#EC0000',
    icon: 'Landmark',
    balance: 636.37,
    isDefault: false,
    cards: []
  },
  {
    id: 'acc-santander-prepago',
    name: 'Prepago Joven Santander',
    bank: 'Banco Santander',
    owner: 'Sergio',
    parentAccountId: 'acc-santander',
    type: 'prepago',
    tag: 'Apple Pay & Compras Diarias',
    iban: '5464 •••• •••• 7520',
    color: '#EA580C',
    icon: 'CreditCard',
    balance: 34.32,
    isDefault: false,
    cards: [
      { id: 'card-san-prepago', name: 'Prepago Joven Santander', last4: '7520', owner: 'Sergio', type: 'prepago', isApplePay: true }
    ]
  },
  {
    id: 'acc-upone',
    name: 'UpOne Cheque Comida',
    bank: 'UpOne · Telefónica',
    owner: 'Sergio',
    type: 'cheque_comida',
    tag: 'Cheque Comida Telefónica',
    iban: 'Tarjeta Comida Empresa',
    color: '#1B6B4B',
    icon: 'Utensils',
    balance: 0,
    isDefault: false,
    cards: [
      { id: 'card-upone-sergio', name: 'UpOne Cheque Comida', last4: 'UpOne', owner: 'Sergio', type: 'comida', isApplePay: true }
    ]
  },
  {
    id: 'acc-bankinter-irene',
    name: 'Bankinter Irene',
    bank: 'Bankinter',
    owner: 'Irene',
    type: 'corriente',
    tag: 'Cuenta & Tarjeta Monedero',
    iban: 'Pendiente extracto',
    color: '#D97706',
    icon: 'Wallet',
    balance: 0,
    isDefault: false,
    cards: [
      { id: 'card-bk-monedero', name: 'Tarjeta Monedero Bankinter', last4: 'Monedero', owner: 'Irene', type: 'prepago', isApplePay: false }
    ]
  }
];

class Database {
  constructor() {
    this.data = null;
    this._pgSyncInterval = null;
    this._pgSaveTimer = null;
    this._pgPendingRelational = false;
    this._pgWriteChain = Promise.resolve();
    this._hasLocalWriteDuringBoot = false;
    this.load();
    this._readyPromise = this.initPgAsync();
  }

  async ready(timeoutMs = 4500) {
    if (!this._readyPromise) return;
    await Promise.race([
      this._readyPromise.catch(() => {}),
      new Promise(resolve => setTimeout(resolve, timeoutMs))
    ]);
  }

  isPostgresConnected() {
    return Boolean(pgService.isConnected);
  }

  createBackup(reason = 'auto') {
    try {
      if (!fs.existsSync(DB_FILE)) return null;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(BACKUPS_DIR, `backup-${timestamp}-${reason}.json`);
      fs.copyFileSync(DB_FILE, backupFile);

      // Keep only latest 25 backups
      const files = fs.readdirSync(BACKUPS_DIR)
        .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
        .sort()
        .reverse();

      if (files.length > 25) {
        files.slice(25).forEach(oldFile => {
          try { fs.unlinkSync(path.join(BACKUPS_DIR, oldFile)); } catch (_) { }
        });
      }
      return { success: true, file: backupFile, timestamp };
    } catch (err) {
      console.error('Error creating backup:', err);
      return null;
    }
  }

  recoverFromLatestBackup() {
    try {
      if (!fs.existsSync(BACKUPS_DIR)) return false;
      const backupFiles = fs.readdirSync(BACKUPS_DIR)
        .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
        .sort()
        .reverse();

      for (const bFile of backupFiles) {
        try {
          const content = fs.readFileSync(path.join(BACKUPS_DIR, bFile), 'utf-8');
          const parsed = JSON.parse(content);
          this.data = parsed;
          this.save();
          console.log(`[Database] Recuperada con éxito desde copia de seguridad: ${bFile}`);
          return true;
        } catch (_) { }
      }
    } catch (err) {
      console.error('Error recuperando respaldo:', err);
    }
    return false;
  }

  ensureLoanTransactionsLinked() {
    if (!this.data || !this.data.finance) return;
    if (!Array.isArray(this.data.finance.loans)) this.data.finance.loans = [];
    if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = [];

    this.data.finance.loans.forEach(loan => {
      const isFamily = Boolean(loan.isFamilyLoan || loan.type === 'familiar');
      if (isFamily && (Number(loan.monthlyPayment) === 0 || !loan.monthlyPayment)) {
        return; // Los préstamos familiares sin cuota periódica no requieren transacción mensual
      }

      // Si es hipoteca bancaria, configurar Sabadell, último día hábil y carencia inicial
      if (loan.type === 'hipoteca') {
        loan.bank = loan.bank || 'Sabadell';
        loan.isLastBusinessDay = true;
        loan.firstPaymentInterestOnly = true;
        loan.accountId = 'acc-sabadell';
      }

      // Buscar transacción vinculada
      let linkedTx = this.data.finance.transactions.find(t => t.loanId === loan.id);
      if (!linkedTx) {
        // Buscar huérfana de hipoteca / préstamo
        linkedTx = this.data.finance.transactions.find(t =>
          (!t.loanId || t.loanId === 'null') &&
          t.type === 'gasto' &&
          (
            (loan.type === 'hipoteca' && (t.title?.toLowerCase().includes('hipoteca') || t.title?.toLowerCase().includes('préstamo') || t.title?.toLowerCase().includes('prestamo'))) ||
            (loan.name && t.title?.toLowerCase().includes(loan.name.toLowerCase()))
          )
        );
        if (linkedTx) {
          linkedTx.loanId = loan.id;
        }
      }

      if (linkedTx) {
        // Sincronizar bidireccionalmente
        if (loan.monthlyPayment !== undefined && parseEuroAmount(loan.monthlyPayment) > 0) {
          linkedTx.amount = parseEuroAmount(loan.monthlyPayment);
        } else if (parseEuroAmount(linkedTx.amount) > 0) {
          loan.monthlyPayment = parseEuroAmount(linkedTx.amount);
        }
        if (loan.isLastBusinessDay) {
          linkedTx.isLastBusinessDay = true;
        }
        if (loan.bank) {
          linkedTx.bank = loan.bank;
          linkedTx.accountId = loan.accountId || this._resolveAccountForTransaction({ bank: loan.bank }).accountId;
        }
        if (loan.dayOfMonth !== undefined && Number(loan.dayOfMonth) > 0) {
          linkedTx.dayOfMonth = Number(loan.dayOfMonth);
        } else if (linkedTx.dayOfMonth) {
          loan.dayOfMonth = Number(linkedTx.dayOfMonth);
        }
        const cleanName = loan.name.toLowerCase().startsWith('cuota') ? loan.name : `Cuota ${loan.name}`;
        linkedTx.title = cleanName;
        linkedTx.category = loan.type === 'hipoteca' ? 'Vivienda' : (loan.type === 'coche' ? 'Vehículo' : 'Préstamos');
        linkedTx.active = true;
      } else if (parseEuroAmount(loan.monthlyPayment) > 0) {
        // Si no existe, crear la transacción para el calendario
        const newTx = {
          id: `fin-loan-${loan.id}`,
          title: loan.name.toLowerCase().startsWith('cuota') ? loan.name : `Cuota ${loan.name}`,
          amount: parseEuroAmount(loan.monthlyPayment),
          type: 'gasto',
          category: loan.type === 'hipoteca' ? 'Vivienda' : (loan.type === 'coche' ? 'Vehículo' : 'Préstamos'),
          frequency: 'mensual',
          dayOfMonth: loan.isLastBusinessDay ? 30 : (Number(loan.dayOfMonth) || 1),
          isLastBusinessDay: Boolean(loan.isLastBusinessDay),
          bank: loan.bank || 'Sabadell',
          accountId: loan.accountId || 'acc-sabadell',
          startDate: loan.startDate ? (loan.startDate.length === 7 ? `${loan.startDate}-01` : loan.startDate) : getLocalISODate(),
          endDate: loan.endDate || null,
          loanId: loan.id,
          active: true,
          isIndefinite: !loan.endDate,
          notes: `Cuota mensual del préstamo ${loan.name}`
        };
        this.data.finance.transactions.push(newTx);
      }
    });
  }

  load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        // Create an automatic safety backup before reading
        this.createBackup('startup');

        const fileContent = fs.readFileSync(DB_FILE, 'utf-8');
        this.data = JSON.parse(fileContent);

        // Ensure finance subcollections exist
        if (!this.data.finance) this.data.finance = {};
        if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = initialSeedData.finance.transactions || [];
        if (!Array.isArray(this.data.finance.loans)) this.data.finance.loans = initialSeedData.finance.loans || [];
        if (!Array.isArray(this.data.finance.goals)) this.data.finance.goals = initialSeedData.finance.goals || [];
        if (!Array.isArray(this.data.finance.accounts) || this.data.finance.accounts.length === 0) {
          this.data.finance.accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
        }
        if (!Array.isArray(this.data.finance.overrides)) this.data.finance.overrides = [];
        if (!this.data.finance.payments) this.data.finance.payments = {};
        if (!Array.isArray(this.data.finance.categories) || this.data.finance.categories.length === 0) {
          this.data.finance.categories = initialSeedData.finance.categories || [];
        }
        // Sanitize any corrupt transaction dayOfMonth (must be integer 1-31)
        (this.data.finance.transactions || []).forEach(tx => {
          if (tx.dayOfMonth !== undefined && tx.dayOfMonth !== null) {
            let d = Number(tx.dayOfMonth);
            if (isNaN(d) || d < 1 || d > 31 || !Number.isInteger(d)) {
              tx.dayOfMonth = Math.min(31, Math.max(1, Math.floor(d) || 1));
            }
          }
        });

        // Ensure mortgage / loan transactions are properly registered and linked to their loan in finance.loans
        this.ensureLoanTransactionsLinked();
      } else {
        console.log('[Database] Inicializando base de datos permanente en:', DB_FILE);
        this.data = JSON.parse(JSON.stringify(initialSeedData));
        this.save();
      }
    } catch (err) {
      console.error('[Database Error] Error cargando base de datos:', err);
      const recovered = this.recoverFromLatestBackup();
      if (!recovered) {
        try {
          const corruptBackup = path.join(DATA_DIR, `domotica_db.corrupt-${Date.now()}.json`);
          if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, corruptBackup);
        } catch (_) { }
        this.data = JSON.parse(JSON.stringify(initialSeedData));
        this.save();
      }
    }
  }

  async initPgAsync() {
    try {
      const ready = await pgService.initSchema();
      if (!ready) {
        console.log('[Database] Modo Neon PostgreSQL inactivo o no disponible. Usando almacenamiento local.');
        return;
      }

      // 1. Cargar estado completo desde Neon si ya existe (sin pisar escrituras locales ocurridas durante el arranque)
      const pgState = await pgService.loadFullState();
      if (pgState && typeof pgState === 'object' && !this._hasLocalWriteDuringBoot) {
        console.log('[Database] Estado financiero y del hogar cargado exitosamente desde Neon PostgreSQL.');
        this.data = pgState;

        // Garantizar subcolecciones
        if (!this.data.finance) this.data.finance = {};
        if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = initialSeedData.finance.transactions || [];
        if (!Array.isArray(this.data.finance.loans)) this.data.finance.loans = initialSeedData.finance.loans || [];
        if (!Array.isArray(this.data.finance.goals)) this.data.finance.goals = initialSeedData.finance.goals || [];
        if (!Array.isArray(this.data.finance.accounts) || this.data.finance.accounts.length === 0) {
          this.data.finance.accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
        }
        if (!Array.isArray(this.data.finance.overrides)) this.data.finance.overrides = [];
        if (!this.data.finance.payments) this.data.finance.payments = {};
        if (!Array.isArray(this.data.finance.categories) || this.data.finance.categories.length === 0) {
          this.data.finance.categories = initialSeedData.finance.categories || [];
        }
        this.ensureLoanTransactionsLinked();
        this.saveLocalOnly();
      } else {
        console.log('[Database] Inicializando primer volcado de datos en Neon PostgreSQL...');
        await pgService.saveFullState(this.data);
        await pgService.syncRelationalData(this.data.finance);
      }

      // 2. Sincronizar gastos puntuales de la tabla dedicada gastos_puntuales
      await this.syncPunctualExpensesFromPg();

      // 3. Temporizador de sondeo cada 30s para automatismos externos que escriban directamente en Postgres
      if (!this._pgSyncInterval) {
        this._pgSyncInterval = setInterval(() => {
          this.syncPunctualExpensesFromPg().catch(err => {
            console.error('[Database BG Sync Error]', err.message);
          });
        }, 30000);
      }
    } catch (err) {
      console.error('[Database initPgAsync Error]', err);
    }
  }

  async syncPunctualExpensesFromPg() {
    if (!pgService.isConnected) return;
    try {
      const rows = await pgService.getPunctualExpenses(500);
      if (!Array.isArray(rows) || rows.length === 0) return;

      if (!this.data.finance) this.data.finance = {};
      if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = [];
      if (!this.data.finance.payments) this.data.finance.payments = {};

      let changed = false;
      for (const row of rows) {
        const existing = this.data.finance.transactions.find(t => t.id === row.id);
        const dateStr = typeof row.fecha === 'string' ? row.fecha.slice(0, 10) : (row.fecha ? getLocalISODate(new Date(row.fecha)) : getLocalISODate());
        const parts = dateStr.split('-');
        const day = parseInt(parts[2], 10) || 1;
        const monthNum = parseInt(parts[1], 10) || 1;
        const monthKey = `${parts[0]}-${parts[1]}`;

        if (!existing) {
          const resolved = this._resolveAccountForTransaction({
            accountId: row.account_id,
            cardId: row.card_id,
            cardName: row.card_name,
            paymentMethod: row.metodo_pago,
            notes: row.notas,
            title: row.titulo
          });
          const newTx = {
            id: row.id,
            title: row.titulo,
            amount: parseEuroAmount(row.importe, 0),
            type: 'gasto',
            category: row.categoria || 'Gastos Puntuales',
            frequency: 'puntual',
            dayOfMonth: day,
            monthOfYear: monthNum,
            active: true,
            startDate: dateStr,
            endDate: dateStr,
            isIndefinite: false,
            notes: row.notas || (row.origen === 'atajos_apple' ? '[Atajo Apple]' : ''),
            source: row.origen || 'atajos_apple',
            paymentMethod: row.metodo_pago || 'Tarjeta',
            accountId: resolved.accountId,
            bank: resolved.bankName,
            cardId: resolved.cardId || row.card_id || null,
            cardName: resolved.cardName || row.card_name || null,
            createdAt: row.creado_en || new Date().toISOString()
          };
          this.data.finance.transactions.push(newTx);
          changed = true;
        } else {
          if (row.account_id && !existing.accountId) {
            existing.accountId = row.account_id;
            changed = true;
          }
          if (row.card_id && !existing.cardId) {
            existing.cardId = row.card_id;
            changed = true;
          }
          if (row.card_name && !existing.cardName) {
            existing.cardName = row.card_name;
            changed = true;
          }
        }

        // Asegurar que figura como pagado en payments
        if (!this.data.finance.payments[monthKey]) {
          this.data.finance.payments[monthKey] = {};
        }
        if (!this.data.finance.payments[monthKey][row.id]) {
          this.data.finance.payments[monthKey][row.id] = {
            paid: true,
            date: dateStr
          };
          changed = true;
        }
      }

      if (changed) {
        this.saveLocalOnly();
        pgService.saveFullState(this.data).catch(() => { });
      }
    } catch (err) {
      console.error('[Database syncPunctualExpensesFromPg Error]', err.message);
    }
  }

  async addPunctualExpenseShortcut(payload = {}) {
    const {
      titulo,
      title,
      concepto,
      importe,
      amount,
      precio,
      categoria,
      category,
      fecha,
      date,
      metodo_pago,
      metodoPago,
      paymentMethod,
      notas,
      notes,
      origen,
      source,
      pagado,
      paid,
      accountId,
      cuenta,
      cardId,
      cardName,
      tarjeta
    } = payload;

    const cleanTitle = (titulo || title || concepto || 'Gasto puntual').trim();

    // Parseo numérico seguro (maneja comas decimales, símbolos €)
    let rawAmount = importe !== undefined ? importe : (amount !== undefined ? amount : precio);
    const cleanAmount = parseEuroAmount(rawAmount, 0);
    if (cleanAmount <= 0) {
      throw new Error('El importe debe ser un número válido mayor que 0.');
    }

    // Fecha en formato YYYY-MM-DD
    let cleanDate = fecha || date;
    if (!cleanDate || typeof cleanDate !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(cleanDate)) {
      cleanDate = getLocalISODate();
    } else {
      cleanDate = cleanDate.slice(0, 10);
    }

    const cleanCategory = (categoria || category || 'Gastos Puntuales').trim();
    const cleanMethod = (metodo_pago || metodoPago || paymentMethod || 'Apple Pay').trim();
    const cleanNotes = (notas || notes || '').trim();
    const cleanOrigin = (origen || source || 'atajos_apple').trim();
    const isPaid = pagado !== undefined ? Boolean(pagado) : (paid !== undefined ? Boolean(paid) : true);

    const resolvedAcc = this._resolveAccountForTransaction({
      accountId: accountId || cuenta,
      cardId,
      cardName: cardName || tarjeta,
      paymentMethod: `${cleanMethod} ${cuenta || ''} ${tarjeta || ''}`.trim(),
      notes: cleanNotes,
      title: cleanTitle
    });

    const id = `gasto-apple-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const parts = cleanDate.split('-');
    const day = parseInt(parts[2], 10) || 1;
    const monthNum = parseInt(parts[1], 10) || 1;
    const monthKey = `${parts[0]}-${parts[1]}`;

    // 1. Guardar en PostgreSQL en la tabla dedicada gastos_puntuales
    if (pgService.isConnected) {
      try {
        await pgService.insertPunctualExpense({
          id,
          titulo: cleanTitle,
          importe: cleanAmount,
          categoria: cleanCategory,
          fecha: cleanDate,
          metodo_pago: cleanMethod,
          notas: cleanNotes,
          origen: cleanOrigin,
          account_id: resolvedAcc.accountId,
          card_id: resolvedAcc.cardId,
          card_name: resolvedAcc.cardName
        });
      } catch (err) {
        console.error('[addPunctualExpenseShortcut PG Error]', err);
      }
    }

    // 2. Añadir a transacciones activas de finanzas
    if (!this.data.finance) this.data.finance = {};
    if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = [];
    if (!this.data.finance.payments) this.data.finance.payments = {};

    const accounts = this.getBankAccounts();
    const targetAcc = accounts.find(a => a.id === resolvedAcc.accountId) || accounts[0];

    const newTx = {
      id,
      title: cleanTitle,
      amount: cleanAmount,
      type: 'gasto',
      category: cleanCategory,
      frequency: 'puntual',
      dayOfMonth: day,
      monthOfYear: monthNum,
      active: true,
      startDate: cleanDate,
      endDate: cleanDate,
      isIndefinite: false,
      notes: cleanNotes ? `[Atajo Apple] ${cleanNotes}` : '[Atajo Apple]',
      source: cleanOrigin,
      paymentMethod: cleanMethod,
      accountId: targetAcc ? targetAcc.id : resolvedAcc.accountId,
      bank: targetAcc ? targetAcc.name : resolvedAcc.bankName,
      cardId: resolvedAcc.cardId || null,
      cardName: resolvedAcc.cardName || cleanMethod,
      createdAt: new Date().toISOString()
    };

    this.data.finance.transactions.push(newTx);

    // 3. Registrar como pagado para el mes correspondiente y descontar saldo
    if (isPaid) {
      if (!this.data.finance.payments[monthKey]) {
        this.data.finance.payments[monthKey] = {};
      }
      this.data.finance.payments[monthKey][id] = {
        paid: true,
        date: cleanDate
      };

      if (targetAcc) {
        targetAcc.balance = Math.round((Number(targetAcc.balance || 0) - cleanAmount) * 100) / 100;
      }
    }

    this.save();

    return {
      success: true,
      id,
      titulo: cleanTitle,
      importe: cleanAmount,
      categoria: cleanCategory,
      fecha: cleanDate,
      metodo_pago: cleanMethod,
      accountId: newTx.accountId,
      cardId: newTx.cardId,
      cardName: newTx.cardName,
      pagado: isPaid,
      message: `Gasto de ${cleanAmount.toFixed(2)}€ ('${cleanTitle}') registrado correctamente en ${targetAcc?.name || 'Neon PostgreSQL'}.`,
      speechFeedback: `Gasto de ${cleanAmount.toFixed(2)} euros por ${cleanTitle} añadido a ${targetAcc?.name || 'Domótica'}.`
    };
  }

  async getPunctualExpensesFromPg(limit = 100) {
    if (pgService.isConnected) {
      await this.syncPunctualExpensesFromPg();
      const rows = await pgService.getPunctualExpenses(limit);
      const txMap = new Map((this.data?.finance?.transactions || []).map(t => [t.id, t]));
      return rows.map(r => {
        const tx = txMap.get(r.id);
        const resolved = this._resolveAccountForTransaction({
          accountId: r.account_id || tx?.accountId,
          cardId: r.card_id || tx?.cardId,
          cardName: r.card_name || tx?.cardName,
          paymentMethod: r.metodo_pago || tx?.paymentMethod,
          notes: r.notas || tx?.notes,
          title: r.titulo || tx?.title
        });
        return {
          ...r,
          accountId: resolved.accountId,
          bankName: resolved.bankName,
          cardId: resolved.cardId || r.card_id || tx?.cardId || null,
          cardName: resolved.cardName || r.card_name || tx?.cardName || null
        };
      });
    }
    // Fallback local
    return (this.data?.finance?.transactions || [])
      .filter(t => t.frequency === 'puntual' || t.source === 'atajos_apple')
      .map(t => {
        const resolved = this._resolveAccountForTransaction(t);
        return {
          id: t.id,
          titulo: t.title,
          importe: t.amount,
          categoria: t.category,
          fecha: t.startDate,
          metodo_pago: t.paymentMethod || 'Tarjeta',
          notas: t.notes,
          origen: t.source || 'manual',
          accountId: resolved.accountId,
          bankName: resolved.bankName,
          cardId: resolved.cardId || t.cardId || null,
          cardName: resolved.cardName || t.cardName || null,
          creado_en: t.createdAt
        };
      });
  }

  async updatePunctualExpense(id, updates = {}) {
    const cleanTitle = (updates.titulo || updates.title || '').trim();
    const rawAmount = updates.importe !== undefined ? updates.importe : updates.amount;
    const cleanAmount = rawAmount !== undefined ? parseEuroAmount(rawAmount, NaN) : undefined;
    const cleanCategory = updates.categoria || updates.category;
    const cleanDate = updates.fecha || updates.date;
    const cleanMethod = updates.metodo_pago || updates.paymentMethod;
    const cleanNotes = updates.notas !== undefined ? updates.notas : updates.notes;
    const cleanAccountId = updates.accountId !== undefined ? updates.accountId : updates.account_id;
    const cleanCardId = updates.cardId !== undefined ? updates.cardId : updates.card_id;
    const cleanCardName = updates.cardName !== undefined ? updates.cardName : updates.card_name;

    let resolvedAcc = null;
    if (cleanAccountId !== undefined || cleanCardId !== undefined || cleanCardName !== undefined) {
      resolvedAcc = this._resolveAccountForTransaction({
        accountId: cleanAccountId,
        cardId: cleanCardId,
        cardName: cleanCardName,
        paymentMethod: cleanMethod
      });
    }

    // 1. Actualizar en PostgreSQL si está conectado
    let pgUpdated = null;
    if (pgService.isConnected) {
      try {
        pgUpdated = await pgService.updatePunctualExpense(id, {
          titulo: cleanTitle || undefined,
          importe: !isNaN(cleanAmount) ? cleanAmount : undefined,
          categoria: cleanCategory || undefined,
          fecha: cleanDate || undefined,
          metodo_pago: cleanMethod || undefined,
          notas: cleanNotes !== undefined ? cleanNotes : undefined,
          account_id: resolvedAcc ? resolvedAcc.accountId : (cleanAccountId || undefined),
          card_id: resolvedAcc ? resolvedAcc.cardId : (cleanCardId || undefined),
          card_name: resolvedAcc ? resolvedAcc.cardName : (cleanCardName || undefined)
        });
      } catch (err) {
        console.error('[Database updatePunctualExpense PG Error]', err);
      }
    }

    // 2. Actualizar en transacciones locales de finanzas
    if (!this.data.finance) this.data.finance = {};
    if (!Array.isArray(this.data.finance.transactions)) this.data.finance.transactions = [];
    if (!this.data.finance.payments) this.data.finance.payments = {};

    const txIndex = this.data.finance.transactions.findIndex(t => t.id === id);
    if (txIndex !== -1) {
      const tx = this.data.finance.transactions[txIndex];
      const oldStartDate = tx.startDate;

      if (cleanTitle) tx.title = cleanTitle;
      if (!isNaN(cleanAmount)) tx.amount = cleanAmount;
      if (cleanCategory) tx.category = cleanCategory;
      if (cleanMethod) tx.paymentMethod = cleanMethod;
      if (cleanNotes !== undefined) tx.notes = cleanNotes;
      if (resolvedAcc) {
        tx.accountId = resolvedAcc.accountId;
        tx.bank = resolvedAcc.bankName;
        tx.cardId = resolvedAcc.cardId || cleanCardId || null;
        tx.cardName = resolvedAcc.cardName || cleanCardName || null;
      } else if (cleanAccountId) {
        tx.accountId = cleanAccountId;
      }
      if (cleanDate) {
        tx.startDate = cleanDate;
        tx.endDate = cleanDate;
        const parts = cleanDate.split('-');
        tx.dayOfMonth = parseInt(parts[2], 10) || tx.dayOfMonth;
        tx.monthOfYear = parseInt(parts[1], 10) || tx.monthOfYear;

        if (oldStartDate) {
          const oldParts = oldStartDate.split('-');
          const oldMonthKey = `${oldParts[0]}-${oldParts[1]}`;
          const newMonthKey = `${parts[0]}-${parts[1]}`;
          if (oldMonthKey !== newMonthKey && this.data.finance.payments[oldMonthKey]?.[id]) {
            const paymentRecord = this.data.finance.payments[oldMonthKey][id];
            delete this.data.finance.payments[oldMonthKey][id];
            if (!this.data.finance.payments[newMonthKey]) {
              this.data.finance.payments[newMonthKey] = {};
            }
            this.data.finance.payments[newMonthKey][id] = {
              ...paymentRecord,
              date: cleanDate
            };
          }
        }
      }
    }

    this.save();
    return {
      success: true,
      id,
      data: pgUpdated || updates
    };
  }

  async deletePunctualExpense(id) {
    return this.deleteFinanceTransaction(id);
  }

  async getDatabaseStatus() {
    let stats = null;
    if (fs.existsSync(DB_FILE)) {
      stats = fs.statSync(DB_FILE);
    }
    const backupFiles = fs.existsSync(BACKUPS_DIR)
      ? fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json'))
      : [];

    const pgStatus = await pgService.getStatus();

    return {
      status: pgStatus.connected ? 'healthy' : 'local_only',
      storageType: pgStatus.connected
        ? 'Neon Serverless PostgreSQL (Nube) + Réplica Local'
        : 'Base de Datos Local en Disco (JSON DB Permanente)',
      dbFile: DB_FILE,
      sizeBytes: stats ? stats.size : 0,
      lastModified: stats ? stats.mtime.toISOString() : null,
      backupsCount: backupFiles.length,
      isMultiDevice: true,
      description: pgStatus.connected
        ? 'Conectado activamente a Neon PostgreSQL (AWS Frankfurt). Todas las finanzas, pagos mensuales y gastos puntuales de Atajos de Apple se sincronizan en la nube.'
        : 'Operando con réplica local. Conexión a Neon PostgreSQL en espera o reintentando.',
      postgres: pgStatus,
      appleShortcuts: {
        endpoint: '/api/finance/shortcuts/gasto',
        method: 'POST',
        totalGastosPuntuales: pgStatus.counts ? pgStatus.counts.gastosPuntuales : 0
      },
      counts: {
        transactions: (this.data?.finance?.transactions || []).length,
        categories: (this.data?.finance?.categories || []).length,
        loans: (this.data?.finance?.loans || []).length,
        goals: (this.data?.finance?.goals || []).length,
        gastosPuntuales: pgStatus.counts ? pgStatus.counts.gastosPuntuales : 0,
        pantryItems: (this.data?.pantry || []).length,
        shoppingItems: (this.data?.shoppingList || []).length,
        documents: (this.data?.documents || []).length
      }
    };
  }

  saveLocalOnly() {
    try {
      const tempFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
      const serialized = JSON.stringify(this.data, null, 2);
      fs.writeFileSync(tempFile, serialized, 'utf-8');
      try {
        fs.renameSync(tempFile, DB_FILE);
      } catch (renameErr) {
        // Fallback seguro en Windows si un proceso externo bloquea temporalmente el destino
        fs.writeFileSync(DB_FILE, serialized, 'utf-8');
        try { fs.unlinkSync(tempFile); } catch (_) {}
      }
    } catch (err) {
      console.error('Error saving local database:', err);
    }
  }

  save({ syncFinanceRelational = true } = {}) {
    this._hasLocalWriteDuringBoot = true;
    this.saveLocalOnly();
    if (!pgService.isConnected) return;

    if (syncFinanceRelational) {
      this._pgPendingRelational = true;
    }

    if (this._pgSaveTimer) {
      clearTimeout(this._pgSaveTimer);
    }

    this._pgSaveTimer = setTimeout(() => {
      this._flushPgWrite();
    }, 350);
  }

  _flushPgWrite() {
    if (this._pgSaveTimer) {
      clearTimeout(this._pgSaveTimer);
      this._pgSaveTimer = null;
    }
    if (!pgService.isConnected) {
      this._pgPendingRelational = false;
      return this._pgWriteChain;
    }

    const shouldSyncRelational = this._pgPendingRelational;
    this._pgPendingRelational = false;
    const snapshot = JSON.parse(JSON.stringify(this.data));

    this._pgWriteChain = this._pgWriteChain.then(async () => {
      try {
        await pgService.saveFullState(snapshot);
      } catch (err) {
        console.error('[PostgreSQL save state error]', err.message);
      }
      if (shouldSyncRelational && snapshot?.finance) {
        try {
          await pgService.syncRelationalData(snapshot.finance);
        } catch (err) {
          console.error('[PostgreSQL sync relational error]', err.message);
        }
      }
    });
    return this._pgWriteChain;
  }

  async flushAndClose() {
    if (this._pgSyncInterval) {
      clearInterval(this._pgSyncInterval);
      this._pgSyncInterval = null;
    }
    if (this._pgSaveTimer) {
      await this._flushPgWrite();
    } else {
      await this._pgWriteChain;
    }
    await pgService.close();
  }

  getExportPayload() {
    const clone = JSON.parse(JSON.stringify(this.data || {}));
    if (clone.domotics?.connectors) {
      if (clone.domotics.connectors.ewelink?.appSecret) {
        clone.domotics.connectors.ewelink.appSecret = '[REDACTED]';
      }
      if (clone.domotics.connectors.homeAssistant?.token) {
        clone.domotics.connectors.homeAssistant.token = '[REDACTED]';
      }
    }
    return clone;
  }

  // --- DASHBOARD & SUMMARY ---
  getDashboardSummary() {
    const today = new Date();

    // Calculate document warranty alerts
    const docs = this.data.documents || [];
    let criticalWarranties = [];
    let warningWarranties = [];

    docs.forEach(doc => {
      if (doc.warrantyExpiryDate) {
        const expiry = new Date(doc.warrantyExpiryDate);
        const diffDays = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
        if (diffDays <= 30) {
          criticalWarranties.push({ ...doc, daysLeft: diffDays, urgency: diffDays <= 0 ? 'expired' : 'critical' });
        } else if (diffDays <= 90) {
          warningWarranties.push({ ...doc, daysLeft: diffDays, urgency: 'warning' });
        }
      }
    });

    // Pantry low stock
    const lowStockPantry = (this.data.pantry || []).filter(p => p.quantity <= (p.minQuantity || 0));

    // Devices on & scenes
    const devices = this.data.domotics.devices || [];
    const scenes = this.data.domotics.scenes || [];
    const devicesOnCount = devices.filter(d => d.state === true).length;
    const totalPowerWatts = devices.reduce((sum, d) => sum + (d.state ? (d.powerWatts || 0) : 0), 0);

    // Current month finance overview (using local calendar month)
    const localYear = today.getFullYear();
    const localMonth = String(today.getMonth() + 1).padStart(2, '0');
    const currentMonthKey = `${localYear}-${localMonth}`;
    const financeSummary = this.calculateMonthFinance(currentMonthKey);
    const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;
    if (financeSummary) {
      financeSummary.totalIncome = round2(financeSummary.totalIncome);
      financeSummary.totalExpenses = round2(financeSummary.totalExpenses);
      financeSummary.projectedBalance = round2(financeSummary.totalIncome - financeSummary.totalExpenses);
      financeSummary.paidIncome = round2(financeSummary.paidIncome);
      financeSummary.paidExpenses = round2(financeSummary.paidExpenses);
      financeSummary.currentActualBalance = round2(financeSummary.paidIncome - financeSummary.paidExpenses);
      financeSummary.pendingExpensesTotal = round2(financeSummary.pendingExpensesTotal);
      financeSummary.upcoming7DaysTotal = round2(financeSummary.upcoming7DaysTotal);
    }

    // Today's meal
    const dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const currentDayId = dayNames[today.getDay()];
    const todayMeal = (this.data.meals.days || []).find(d => d.id === currentDayId) || this.data.meals.days[0];

    return {
      alerts: {
        criticalCount: criticalWarranties.length,
        warningCount: warningWarranties.length,
        criticalItems: criticalWarranties,
        warningItems: warningWarranties,
        lowStockPantryCount: lowStockPantry.length,
        lowStockItems: lowStockPantry
      },
      domotics: {
        activeDevicesCount: devicesOnCount,
        totalDevicesCount: devices.length,
        totalPowerWatts,
        scenes: scenes.map(s => ({ id: s.id, name: s.name, description: s.description, icon: s.icon, active: Boolean(s.active) }))
      },
      finance: financeSummary,
      meals: {
        today: todayMeal,
        shoppingPendingCount: (this.data.shoppingList || []).filter(s => !s.checked).length,
        shoppingPreview: (this.data.shoppingList || []).filter(s => !s.checked).slice(0, 5)
      },
      database: {
        postgresConnected: Boolean(pgService.isConnected)
      }
    };
  }

  // --- MEALS & RECIPES ---
  getMeals() {
    return this.data.meals;
  }

  updateMealPlan(days) {
    this.data.meals.days = days;
    this.save({ syncFinanceRelational: false });
    return this.data.meals.days;
  }

  updateDayMeal(dayId, updates) {
    const day = this.data.meals.days.find(d => d.id === dayId);
    if (day) {
      Object.assign(day, updates);
      this.save({ syncFinanceRelational: false });
    }
    return day;
  }

  suggestRandomMenu() {
    const sampleDishes = {
      breakfast: [
        "Tostadas con Aguacate y Huevo Poché",
        "Avena Caliente con Plátano y Crema de Cacahuete",
        "Yogur Griego con Chía, Frutos Rojos y Miel",
        "Tostada de Pan de Centeno con Tomate y AOVE",
        "Batido Verde de Espinacas, Manzana y Jengibre",
        "Tortilla de Claras con Pavo y Queso Fresco",
        "Pancakes de Avena con Fresas Frescas",
        "Kéfir con Nueces, Manzana y Canela",
        "Mollete Integral con Aceite y Jamón Ibérico"
      ],
      lunch: [
        "Salmón a la Plancha con Espárragos Trigueros",
        "Lentejas Pardinas con Calabaza y Laurel",
        "Pasta Integral al Pesto con Tomates Cherry",
        "Pechuga de Pollo al Limón con Arroz Salvaje",
        "Arroz Mediterráneo con Verduras de Temporada",
        "Guiso Tradicional de Garbanzos y Espinacas",
        "Pescado Blanco al Papillote con Verduras",
        "Albondiguillas de Pavo en Salsa de Verduras",
        "Berenjenas Rellenas de Atún y Tomate Casero",
        "Pollo al Curry Suave con Arroz Basmati"
      ],
      dinner: [
        "Crema de Calabacín con Semillas de Girasol",
        "Ensalada Templada de Quinoa y Atún",
        "Revuelto de Champiñones y Ajetes Tiernos",
        "Wrap Integral de Hummus, Espinacas y Pavo",
        "Sopa Ligera de Miso y Fideos de Arroz",
        "Tartar de Salmón con Aguacate",
        "Tortilla Francesa con Ensalada Mixta",
        "Merluza al Horno con Limón y Brócoli",
        "Crema de Calabaza Asada con Queso Feta"
      ]
    };

    const shuffle = (arr) => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const breakfasts = shuffle(sampleDishes.breakfast);
    const lunches = shuffle(sampleDishes.lunch);
    const dinners = shuffle(sampleDishes.dinner);

    const newDays = this.data.meals.days.map((day, idx) => ({
      ...day,
      breakfast: breakfasts[idx % breakfasts.length],
      lunch: lunches[idx % lunches.length],
      dinner: dinners[idx % dinners.length]
    }));

    this.data.meals.days = newDays;
    this.save({ syncFinanceRelational: false });
    return this.data.meals.days;
  }

  // --- PANTRY ---
  getPantry() {
    return this.data.pantry || [];
  }

  addPantryItem(item) {
    const newItem = {
      id: `pan-${Date.now()}`,
      name: item.name,
      zone: item.zone || 'despensa', // 'nevera' | 'congelador' | 'despensa'
      quantity: Number(item.quantity) || 1,
      unit: item.unit || 'ud',
      minQuantity: Number(item.minQuantity) || 1,
      category: item.category || 'General',
      expiration: item.expiration || null,
      updatedAt: new Date().toISOString()
    };
    this.data.pantry.push(newItem);
    this.save({ syncFinanceRelational: false });
    return newItem;
  }

  updatePantryItem(id, updates) {
    const item = this.data.pantry.find(p => p.id === id);
    if (item) {
      if (updates.quantity !== undefined) updates.quantity = Math.max(0, Number(updates.quantity));
      Object.assign(item, updates, { updatedAt: new Date().toISOString() });
      this.save({ syncFinanceRelational: false });
    }
    return item;
  }

  adjustPantryQuantity(id, delta) {
    const item = this.data.pantry.find(p => p.id === id);
    if (item) {
      item.quantity = Math.max(0, (item.quantity || 0) + delta);
      item.updatedAt = new Date().toISOString();
      this.save({ syncFinanceRelational: false });
    }
    return item;
  }

  deletePantryItem(id) {
    this.data.pantry = this.data.pantry.filter(p => p.id !== id);
    this.save({ syncFinanceRelational: false });
    return { success: true, id };
  }

  // --- SHOPPING LIST & SMART SYNC ---
  getShoppingList() {
    return this.data.shoppingList || [];
  }

  addShoppingItem(item) {
    const newItem = {
      id: `shop-${Date.now()}`,
      name: item.name,
      category: item.category || 'Varios',
      quantity: item.quantity || '1 ud',
      checked: Boolean(item.checked),
      fromMealPlan: Boolean(item.fromMealPlan),
      notes: item.notes || ''
    };
    this.data.shoppingList.push(newItem);
    this.save({ syncFinanceRelational: false });
    return newItem;
  }

  updateShoppingItem(id, updates) {
    const item = this.data.shoppingList.find(s => s.id === id);
    if (item) {
      Object.assign(item, updates);
      this.save({ syncFinanceRelational: false });
    }
    return item;
  }

  deleteShoppingItem(id) {
    this.data.shoppingList = this.data.shoppingList.filter(s => s.id !== id);
    this.save({ syncFinanceRelational: false });
    return { success: true, id };
  }

  clearCheckedShoppingItems() {
    this.data.shoppingList = this.data.shoppingList.filter(s => !s.checked);
    this.save({ syncFinanceRelational: false });
    return this.data.shoppingList;
  }

  // Smart Sync: compare weekly meal plan & low pantry stock to auto-generate missing items
  syncShoppingListFromPlan() {
    const pantry = this.data.pantry || [];
    const recipes = this.data.meals.recipes || [];
    const mealDays = this.data.meals.days || [];
    const existingShopping = this.data.shoppingList || [];

    const addedItems = [];

    const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // 1. Check ingredients needed for the planned lunch/dinner recipes
    mealDays.forEach(day => {
      [day.lunch, day.dinner].forEach(mealName => {
        if (!mealName) return;
        const matchingRecipe = recipes.find(r => mealName.toLowerCase().includes(r.name.toLowerCase()) || r.name.toLowerCase().includes(mealName.toLowerCase()));
        if (matchingRecipe && matchingRecipe.ingredients) {
          matchingRecipe.ingredients.forEach(ing => {
            const ingClean = (ing.name || '').trim().toLowerCase();
            const inPantry = pantry.find(p => {
              const pClean = (p.name || '').trim().toLowerCase();
              if (pClean === ingClean) return true;
              const re1 = new RegExp(`(^|\\s)${escapeRegex(ingClean)}($|\\s)`, 'i');
              const re2 = new RegExp(`(^|\\s)${escapeRegex(pClean)}($|\\s)`, 'i');
              return re1.test(pClean) || re2.test(ingClean);
            });
            const isOutOfStock = !inPantry || inPantry.quantity <= 0;
            const alreadyInShopping = existingShopping.some(s => s.name.toLowerCase() === ingClean);

            if (isOutOfStock && !alreadyInShopping && !addedItems.some(a => a.name.toLowerCase() === ingClean)) {
              const newItem = {
                id: `shop-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                name: ing.name,
                category: ing.zone === 'nevera' ? 'Frescos' : 'Despensa',
                quantity: `${ing.amount} ${ing.unit}`,
                checked: false,
                fromMealPlan: true,
                notes: `Necesario para ${matchingRecipe.name}`
              };
              this.data.shoppingList.push(newItem);
              addedItems.push(newItem);
            }
          });
        }
      });
    });

    // 2. Also check items below minQuantity in pantry
    pantry.forEach(p => {
      if (p.quantity <= (p.minQuantity || 0)) {
        const pClean = (p.name || '').trim().toLowerCase();
        const alreadyInShopping = this.data.shoppingList.some(s => s.name.toLowerCase() === pClean);
        if (!alreadyInShopping) {
          const newItem = {
            id: `shop-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            name: p.name,
            category: p.category || 'Despensa',
            quantity: `${Math.max(1, p.minQuantity - p.quantity)} ${p.unit}`,
            checked: false,
            fromMealPlan: true,
            notes: `Stock bajo en ${p.zone} (disponible: ${p.quantity} ${p.unit})`
          };
          this.data.shoppingList.push(newItem);
          addedItems.push(newItem);
        }
      }
    });

    this.save({ syncFinanceRelational: false });
    return {
      shoppingList: this.data.shoppingList,
      newlyAddedCount: addedItems.length,
      addedItems
    };
  }

  // --- FINANCE ENGINE WITH RECURRENCE, CALENDAR, LONG-TERM & LOANS ---
  // --- FINANCE CATEGORIES & GROUPINGS ---
  getFinanceCategories() {
    return this.data.finance.categories || [];
  }

  addFinanceCategory(category) {
    if (!this.data.finance.categories) this.data.finance.categories = [];
    const name = (category.name || '').trim();
    if (!name) throw new Error('El nombre de la categoría es obligatorio');

    // Check if category already exists
    const existing = this.data.finance.categories.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;

    const newCat = {
      id: `cat-${Date.now()}`,
      name,
      group: (category.group || '').trim() || 'Personalizados',
      color: category.color || '#f59e0b',
      icon: category.icon || 'Tag',
      isDefault: false
    };
    this.data.finance.categories.push(newCat);
    this.save();
    return newCat;
  }

  deleteFinanceCategory(id) {
    if (this.data.finance.categories) {
      this.data.finance.categories = this.data.finance.categories.filter(c => c.id !== id);
      this.save();
    }
    return { success: true, id };
  }

  getFinanceTransactions() {
    return this.data.finance.transactions || [];
  }

  addFinanceTransaction(tx) {
    let day = Number(tx.dayOfMonth);
    const startDate = tx.startDate || getLocalMonthKey();

    // If dayOfMonth was not explicitly set but startDate is YYYY-MM-DD, extract day
    if ((!day || isNaN(day)) && startDate && startDate.length >= 10) {
      const parts = startDate.split('-');
      if (parts[2]) day = parseInt(parts[2], 10);
    }
    if (!day || isNaN(day)) day = 1;
    day = Math.min(31, Math.max(1, Math.floor(day)));

    let monthOfYear = tx.monthOfYear ? Number(tx.monthOfYear) : null;
    if (!monthOfYear && startDate) {
      const parts = startDate.split('-');
      if (parts[1]) {
        const m = parseInt(parts[1], 10);
        if (!isNaN(m) && m >= 1 && m <= 12) monthOfYear = m;
      }
    }

    const resolvedAcc = this._resolveAccountForTransaction(tx);

    const newTx = {
      id: `fin-${Date.now()}`,
      title: tx.title,
      amount: parseEuroAmount(tx.amount, 0),
      type: tx.type || 'gasto', // 'ingreso' | 'gasto'
      category: tx.category || 'General',
      frequency: tx.frequency || 'mensual', // 'mensual' | 'trimestral' | 'semestral' | 'anual' | 'puntual'
      dayOfMonth: day,
      monthOfYear: monthOfYear,
      active: tx.active !== false,
      startDate: startDate,
      endDate: tx.endDate || null,
      isIndefinite: tx.isIndefinite !== false,
      yearlyIncreasePct: tx.yearlyIncreasePct ? Number(tx.yearlyIncreasePct) : 0,
      loanId: tx.loanId || null,
      accountId: resolvedAcc.accountId,
      bank: tx.bank || resolvedAcc.bankName,
      cardId: tx.cardId || resolvedAcc.cardId || null,
      cardName: tx.cardName || resolvedAcc.cardName || null,
      paymentMethod: tx.paymentMethod || resolvedAcc.cardName || null,
      activeMonths: Array.isArray(tx.activeMonths) ? tx.activeMonths.map(Number).filter(n => n >= 1 && n <= 12) : null,
      rateSteps: Array.isArray(tx.rateSteps) ? tx.rateSteps : [],
      extraPays: Array.isArray(tx.extraPays) ? tx.extraPays : [],
      notes: tx.notes || '',
      createdAt: new Date().toISOString()
    };
    if (!this.data.finance.transactions) this.data.finance.transactions = [];
    this.data.finance.transactions.push(newTx);

    // If initialPaid is true, immediately mark as paid for this month (e.g. for everyday groceries)
    if (tx.initialPaid) {
      const monthKey = startDate.slice(0, 7);
      if (!this.data.finance.payments) this.data.finance.payments = {};
      if (!this.data.finance.payments[monthKey]) this.data.finance.payments[monthKey] = {};
      this.data.finance.payments[monthKey][newTx.id] = {
        paid: true,
        date: startDate.length >= 10 ? startDate : getLocalISODate()
      };
    }

    this.save();
    return newTx;
  }

  toggleTransactionActive(id) {
    const tx = (this.data.finance.transactions || []).find(t => t.id === id);
    if (!tx) return null;
    tx.active = !tx.active;
    this.save();
    return tx;
  }

  updateFinanceTransaction(id, updates, mode = 'future') {
    // Soporte directo para actualizar una Paga Extra desde el calendario o modal de edición
    const resolvedExtra = this._resolveExtraPay(id);
    if (resolvedExtra) {
      const { extra } = resolvedExtra;
      if (updates.title !== undefined) extra.title = updates.title;
      if (updates.amount !== undefined) extra.amount = parseEuroAmount(updates.amount, extra.amount);
      if (updates.dayOfMonth !== undefined) {
        const d = parseInt(updates.dayOfMonth, 10);
        if (!isNaN(d)) extra.dayOfMonth = Math.min(31, Math.max(1, d));
      }
      if (updates.monthOfYear !== undefined && updates.monthOfYear !== null) {
        const m = parseInt(updates.monthOfYear, 10);
        if (!isNaN(m) && m >= 1 && m <= 12) extra.month = m;
      }
      if (updates.notes !== undefined) extra.notes = updates.notes;
      this.save();
      return { type: 'extra_pay_updated', transaction: extra };
    }

    const tx = (this.data.finance.transactions || []).find(t => t.id === id);
    if (tx) {
      if (updates.amount !== undefined) {
        updates.amount = parseEuroAmount(updates.amount, tx.amount);
      }
      if (updates.dayOfMonth !== undefined) {
        let d = parseInt(updates.dayOfMonth, 10);
        if (!isNaN(d)) {
          updates.dayOfMonth = Math.min(31, Math.max(1, d));
          if (tx.startDate) {
            const parts = tx.startDate.split('-');
            tx.startDate = `${parts[0]}-${parts[1] || '01'}-${String(updates.dayOfMonth).padStart(2, '0')}`;
          }
        }
      }
      if (updates.monthOfYear !== undefined) updates.monthOfYear = updates.monthOfYear ? Number(updates.monthOfYear) : null;
      if (updates.yearlyIncreasePct !== undefined) updates.yearlyIncreasePct = Number(updates.yearlyIncreasePct);
      if (updates.active !== undefined) tx.active = Boolean(updates.active);
      if (updates.activeMonths !== undefined) {
        tx.activeMonths = Array.isArray(updates.activeMonths) ? updates.activeMonths.map(Number).filter(n => n >= 1 && n <= 12) : null;
      }
      if (updates.rateSteps !== undefined) {
        tx.rateSteps = Array.isArray(updates.rateSteps) ? updates.rateSteps : [];
      }
      if (updates.extraPays !== undefined) {
        tx.extraPays = Array.isArray(updates.extraPays) ? updates.extraPays : [];
      }
      if (updates.startDate !== undefined) tx.startDate = updates.startDate;
      if (updates.endDate !== undefined) tx.endDate = updates.endDate || null;
      if (updates.isIndefinite !== undefined) tx.isIndefinite = Boolean(updates.isIndefinite);
      if (updates.title !== undefined) tx.title = updates.title;
      if (updates.type !== undefined) tx.type = updates.type;
      if (updates.category !== undefined) tx.category = updates.category;
      if (updates.frequency !== undefined) tx.frequency = updates.frequency;
      if (updates.notes !== undefined) tx.notes = updates.notes;
      if (updates.loanId !== undefined) tx.loanId = updates.loanId || null;
      if (updates.accountId !== undefined || updates.cardId !== undefined || updates.cardName !== undefined) {
        const resolved = this._resolveAccountForTransaction({
          ...tx,
          ...updates
        });
        tx.accountId = resolved.accountId;
        tx.bank = updates.bank || resolved.bankName;
        tx.cardId = updates.cardId !== undefined ? (updates.cardId || null) : (resolved.cardId || null);
        tx.cardName = updates.cardName !== undefined ? (updates.cardName || null) : (resolved.cardName || null);
        if (updates.paymentMethod === undefined && tx.cardName) {
          tx.paymentMethod = tx.cardName;
        }
      }

      Object.assign(tx, updates);

      // Si es gasto puntual también presente en gastos_puntuales, mantener sincronizado Postgres
      if (pgService.isConnected && String(tx.id).startsWith('gasto-')) {
        pgService.updatePunctualExpense(tx.id, {
          titulo: tx.title,
          importe: tx.amount,
          categoria: tx.category,
          fecha: tx.startDate && tx.startDate.length >= 10 ? tx.startDate.slice(0, 10) : undefined,
          metodo_pago: tx.paymentMethod,
          notas: tx.notes,
          account_id: tx.accountId || null,
          card_id: tx.cardId || null,
          card_name: tx.cardName || null
        }).catch(() => {});
      }

      // Sincronización bidireccional con el préstamo asociado
      if (tx.loanId) {
        const loan = (this.data.finance.loans || []).find(l => l.id === tx.loanId);
        if (loan) {
          if (tx.amount !== undefined) loan.monthlyPayment = Number(tx.amount);
          if (tx.dayOfMonth !== undefined) loan.dayOfMonth = Number(tx.dayOfMonth);
          if (updates.title) loan.name = tx.title.replace(/^cuota\s+/i, '');
        }
      }

      this.save();
      return { type: 'rule_updated', transaction: tx };
    }

    // Check if updating an override
    const override = (this.data.finance.overrides || []).find(o => o.id === id || o.transactionId === id);
    if (override) {
      if (updates.amount !== undefined) {
        override.amount = parseEuroAmount(updates.amount, override.amount);
      }
      if (updates.title !== undefined) override.title = updates.title;
      if (updates.category !== undefined) override.category = updates.category;
      if (updates.dayOfMonth !== undefined) {
        let d = parseInt(updates.dayOfMonth, 10);
        if (!isNaN(d)) override.dayOfMonth = Math.min(31, Math.max(1, d));
      }
      if (updates.notes !== undefined) override.notes = updates.notes;
      this.save();
      return { type: 'override_updated', transaction: override };
    }

    return null;
  }

  _resolveAccountForTransaction(tx = {}) {
    const accounts = this.getBankAccounts();
    const defaultAcc = accounts.find((a) => a.isDefault) || accounts[0] || DEFAULT_ACCOUNTS[0];

    const findCardInAccount = (acc, cardId, cardName) => {
      const cards = Array.isArray(acc?.cards) ? acc.cards : [];
      if (cardId) {
        const byId = cards.find((c) => c.id === cardId);
        if (byId) return byId;
      }
      if (cardName) {
        const needle = String(cardName).toLowerCase();
        const byName = cards.find((c) =>
          (c.name && needle.includes(c.name.toLowerCase())) ||
          (c.last4 && needle.includes(String(c.last4).toLowerCase()))
        );
        if (byName) return byName;
      }
      return null;
    };

    // 1. Coincidencia directa por accountId existente en cuentas activas
    if (tx.accountId) {
      const directAcc = accounts.find((a) => a.id === tx.accountId);
      if (directAcc) {
        const card = findCardInAccount(directAcc, tx.cardId, tx.cardName || tx.paymentMethod);
        return {
          accountId: directAcc.id,
          bankName: directAcc.name,
          accountColor: directAcc.color || '#0084C9',
          cardId: card?.id || tx.cardId || null,
          cardName: card ? `${card.name}${card.last4 && card.last4 !== 'UpOne' && card.last4 !== 'Monedero' ? ` ··${card.last4}` : ''}` : (tx.cardName || tx.paymentMethod || directAcc.name)
        };
      }
    }

    // 2. Coincidencia por cardId en cualquier cuenta
    if (tx.cardId) {
      for (const acc of accounts) {
        const card = findCardInAccount(acc, tx.cardId, null);
        if (card) {
          return {
            accountId: acc.id,
            bankName: acc.name,
            accountColor: acc.color || '#0084C9',
            cardId: card.id,
            cardName: `${card.name}${card.last4 && card.last4 !== 'UpOne' && card.last4 !== 'Monedero' ? ` ··${card.last4}` : ''}`
          };
        }
      }
    }

    // 3. Detección inteligente por texto (tarjeta, banco, comercio o notas)
    const haystack = [tx.bank, tx.cardName, tx.paymentMethod, tx.notes, tx.title, tx.category]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const pickById = (accId, preferredCardId = null, fallbackLabel = null) => {
      const found = accounts.find((a) => a.id === accId);
      if (!found) return null;
      const card = findCardInAccount(found, preferredCardId, haystack) || (Array.isArray(found.cards) && found.cards.length === 1 ? found.cards[0] : null);
      return {
        accountId: found.id,
        bankName: found.name,
        accountColor: found.color || '#0084C9',
        cardId: card?.id || tx.cardId || null,
        cardName: card ? `${card.name}${card.last4 && card.last4 !== 'UpOne' && card.last4 !== 'Monedero' ? ` ··${card.last4}` : ''}` : (fallbackLabel || tx.paymentMethod || found.name)
      };
    };

    if (haystack.includes('upone') || haystack.includes('cheque comida') || haystack.includes('eurest') || haystack.includes('telefonica cafeteria')) {
      const r = pickById('acc-upone', 'card-upone-sergio', 'UpOne Cheque Comida');
      if (r) return r;
    }
    if (haystack.includes('7520') || haystack.includes('prepago')) {
      const r = pickById('acc-santander-prepago', 'card-san-prepago', 'Prepago Joven ··7520');
      if (r) return r;
    }
    if (haystack.includes('santander') || haystack.includes('bizum')) {
      const r = pickById('acc-santander', null, 'Cuenta Online Santander');
      if (r) return r;
    }
    if (haystack.includes('bankinter') || haystack.includes('monedero')) {
      const r = pickById('acc-bankinter-irene', 'card-bk-monedero', 'Bankinter Irene');
      if (r) return r;
    }
    if (haystack.includes('6010')) {
      const r = pickById('acc-sabadell', 'card-sab-irene', 'Débito Sabadell Irene ··6010');
      if (r) return r;
    }
    if (haystack.includes('7010')) {
      const r = pickById('acc-sabadell', 'card-sab-sergio', 'Débito Sabadell Sergio ··7010');
      if (r) return r;
    }

    return {
      accountId: defaultAcc.id,
      bankName: defaultAcc.name,
      accountColor: defaultAcc.color || '#0084C9',
      cardId: null,
      cardName: tx.paymentMethod || (tx.type === 'ingreso' ? 'Transferencia Nómina' : 'Recibo Domiciliado')
    };
  }

  _resolveExtraPay(compositeId) {
    if (!compositeId || typeof compositeId !== 'string' || !compositeId.includes('_extra_')) return null;
    const [parentId, extraKey] = compositeId.split('_extra_');
    const parentTx = (this.data.finance?.transactions || []).find((t) => t.id === parentId);
    if (!parentTx || !Array.isArray(parentTx.extraPays)) return null;
    const idx = parentTx.extraPays.findIndex((e, i) => String(e.id || i) === extraKey);
    if (idx === -1) return null;
    return { parentTx, extra: parentTx.extraPays[idx], idx };
  }

  _getEffectiveRateStep(tx, monthKey) {
    if (!tx || !Array.isArray(tx.rateSteps) || tx.rateSteps.length === 0) return null;
    const matches = tx.rateSteps.filter((step) => {
      const stepStart = step.startDate ? step.startDate.slice(0, 7) : null;
      const stepEnd = step.endDate ? step.endDate.slice(0, 7) : null;
      if (stepStart && monthKey < stepStart) return false;
      if (stepEnd && monthKey > stepEnd) return false;
      return true;
    });
    if (matches.length === 0) return null;
    matches.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
    return matches[0];
  }

  moveTransactionDay(id, targetDay, monthKey) {
    const safeDay = Math.min(31, Math.max(1, parseInt(targetDay, 10) || 1));

    // Soporte completo para mover una Paga Extra en el calendario
    const resolvedExtra = this._resolveExtraPay(id);
    if (resolvedExtra) {
      resolvedExtra.extra.dayOfMonth = safeDay;
      if (monthKey) {
        this.createMonthOverride(id, monthKey, { dayOfMonth: safeDay });
      }
      this.save();
      return { success: true, id, targetDay: safeDay };
    }

    const tx = (this.data.finance.transactions || []).find(t => t.id === id);
    if (tx) {
      tx.dayOfMonth = safeDay;
      if (tx.startDate) {
        const parts = tx.startDate.split('-');
        tx.startDate = `${parts[0]}-${parts[1] || '01'}-${String(safeDay).padStart(2, '0')}`;
      }
      if (tx.loanId) {
        const loan = (this.data.finance.loans || []).find(l => l.id === tx.loanId);
        if (loan) loan.dayOfMonth = safeDay;
      }
      if (monthKey) {
        this.createMonthOverride(id, monthKey, { dayOfMonth: safeDay });
      }
      this.save();
      return { success: true, id, targetDay: safeDay };
    }

    const override = (this.data.finance.overrides || []).find(o => o.id === id);
    if (override) {
      override.dayOfMonth = safeDay;
      this.save();
      return { success: true, id, targetDay: safeDay };
    }

    return { success: false, error: 'Transacción no encontrada' };
  }

  createMonthOverride(txId, month, updates) {
    if (!this.data.finance.overrides) this.data.finance.overrides = [];

    const overrideById = (this.data.finance.overrides || []).find(o => o.id === txId);
    const realTxId = overrideById ? overrideById.transactionId : txId;

    const existingIndex = this.data.finance.overrides.findIndex(o => (o.transactionId === realTxId || o.id === txId) && o.month === month);
    const existingOverride = existingIndex >= 0 ? this.data.finance.overrides[existingIndex] : overrideById;
    const tx = (this.data.finance.transactions || []).find(t => t.id === realTxId);
    const resolvedExtra = !tx ? this._resolveExtraPay(realTxId) : null;

    let defaultAmt = 0;
    let defaultTitle = 'Modificación Puntual';
    let defaultDay = 1;
    let defaultCategory = 'General';

    if (existingOverride?.amount !== undefined) {
      defaultAmt = existingOverride.amount;
    } else if (resolvedExtra) {
      const parentStep = this._getEffectiveRateStep(resolvedExtra.parentTx, month);
      const baseParentAmt = parentStep?.amount !== undefined && parentStep.amount !== ''
        ? parseEuroAmount(parentStep.amount, resolvedExtra.parentTx.amount)
        : parseEuroAmount(resolvedExtra.parentTx.amount, 0);
      defaultAmt = (resolvedExtra.extra.amount !== undefined && resolvedExtra.extra.amount !== null && resolvedExtra.extra.amount !== '')
        ? parseEuroAmount(resolvedExtra.extra.amount, baseParentAmt)
        : baseParentAmt;
    } else if (tx) {
      const step = this._getEffectiveRateStep(tx, month);
      defaultAmt = step?.amount !== undefined && step.amount !== '' ? parseEuroAmount(step.amount, tx.amount) : parseEuroAmount(tx.amount, 0);
    }

    if (resolvedExtra) {
      defaultTitle = resolvedExtra.extra.title || `Paga Extra ${resolvedExtra.parentTx.title}`;
      defaultDay = Number(resolvedExtra.extra.dayOfMonth) || 25;
      defaultCategory = resolvedExtra.parentTx.category || 'Nóminas';
    } else if (tx) {
      defaultTitle = tx.title;
      defaultDay = tx.dayOfMonth || 1;
      defaultCategory = tx.category || 'General';
    }

    const overrideObj = {
      id: existingOverride ? existingOverride.id : `ovr-${Date.now()}`,
      transactionId: realTxId,
      month: month,
      title: updates.title !== undefined ? updates.title : (existingOverride?.title || defaultTitle),
      amount: updates.amount !== undefined ? parseEuroAmount(updates.amount, defaultAmt) : defaultAmt,
      dayOfMonth: updates.dayOfMonth !== undefined ? Number(updates.dayOfMonth) : (existingOverride?.dayOfMonth !== undefined ? existingOverride.dayOfMonth : defaultDay),
      category: updates.category !== undefined ? updates.category : (existingOverride?.category || defaultCategory),
      excluded: updates.excluded !== undefined ? Boolean(updates.excluded) : (existingOverride?.excluded || false),
      notes: updates.notes !== undefined ? updates.notes : (existingOverride?.notes || 'Modificado solo para este mes'),
      createdAt: existingOverride?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existingIndex >= 0) {
      this.data.finance.overrides[existingIndex] = overrideObj;
    } else {
      this.data.finance.overrides.push(overrideObj);
    }

    this.save();
    return overrideObj;
  }

  excludeTransactionFromMonth(txId, month) {
    return this.createMonthOverride(txId, month, { excluded: true, amount: 0, notes: 'Excluido solo para este mes' });
  }

  deleteMonthOverride(overrideId) {
    if (this.data.finance.overrides) {
      this.data.finance.overrides = this.data.finance.overrides.filter(o => o.id !== overrideId && o.transactionId !== overrideId);
      this.save();
    }
    return { success: true };
  }

  deleteFinanceTransaction(id) {
    // Soporte para eliminar una paga extra directamente
    const resolvedExtra = this._resolveExtraPay(id);
    if (resolvedExtra) {
      resolvedExtra.parentTx.extraPays.splice(resolvedExtra.idx, 1);
      if (this.data.finance.overrides) {
        this.data.finance.overrides = this.data.finance.overrides.filter(o => o.transactionId !== id);
      }
      if (this.data.finance.payments) {
        Object.keys(this.data.finance.payments).forEach(monthKey => {
          if (this.data.finance.payments[monthKey]) delete this.data.finance.payments[monthKey][id];
        });
      }
      this.save();
      return { success: true, id };
    }

    // Determine if id is an override id or transaction id
    const override = (this.data.finance.overrides || []).find(o => o.id === id);
    const targetTxId = override ? override.transactionId : id;

    // Delete associated loan if applicable
    const tx = (this.data.finance.transactions || []).find(t => t.id === targetTxId || t.id === id);
    if (tx && tx.loanId) {
      this.data.finance.loans = (this.data.finance.loans || []).filter(l => l.id !== tx.loanId);
    }

    // Delete master transaction
    this.data.finance.transactions = (this.data.finance.transactions || []).filter(t => t.id !== targetTxId && t.id !== id);

    // Delete all overrides for this transaction (or this specific override)
    if (this.data.finance.overrides) {
      this.data.finance.overrides = this.data.finance.overrides.filter(o => o.transactionId !== targetTxId && o.id !== id);
    }

    // Clean up payments for this transaction
    if (this.data.finance.payments) {
      Object.keys(this.data.finance.payments).forEach(monthKey => {
        if (this.data.finance.payments[monthKey]) {
          delete this.data.finance.payments[monthKey][targetTxId];
          delete this.data.finance.payments[monthKey][id];
        }
      });
    }

    // Clean up punctual expenses in PostgreSQL if present
    if (pgService.isConnected) {
      pgService.deletePunctualExpense(targetTxId).catch(() => { });
    }

    this.save();
    return { success: true, id: targetTxId };
  }

  togglePaymentStatus(month, txId, paid) {
    if (!this.data.finance.payments) this.data.finance.payments = {};
    if (!this.data.finance.payments[month]) this.data.finance.payments[month] = {};

    const prevPaid = Boolean(this.data.finance.payments[month]?.[txId]?.paid);
    const newPaid = Boolean(paid);

    this.data.finance.payments[month][txId] = {
      paid: newPaid,
      date: newPaid ? getLocalISODate() : null
    };

    // Ajustar saldo real en vivo de la cuenta bancaria con el importe EXACTO (respetando extraPays, rateSteps y overrides)
    if (prevPaid !== newPaid) {
      const resolvedExtra = this._resolveExtraPay(txId);
      const allTx = this.data.finance.transactions || [];
      const tx = resolvedExtra ? resolvedExtra.parentTx : allTx.find(t => t.id === txId);

      if (tx) {
        const accounts = this.getBankAccounts();
        const resolved = this._resolveAccountForTransaction(tx);
        const acc = accounts.find(a => a.id === resolved.accountId) || accounts[0];
        if (acc) {
          const override = (this.data.finance.overrides || []).find(o => o.transactionId === txId && o.month === month);
          const step = this._getEffectiveRateStep(tx, month);
          let amt;

          if (override?.amount !== undefined) {
            amt = parseEuroAmount(override.amount, 0);
          } else if (resolvedExtra) {
            const baseParentAmt = step?.amount !== undefined && step.amount !== ''
              ? parseEuroAmount(step.amount, tx.amount)
              : parseEuroAmount(tx.amount, 0);
            amt = (resolvedExtra.extra.amount !== undefined && resolvedExtra.extra.amount !== null && resolvedExtra.extra.amount !== '')
              ? parseEuroAmount(resolvedExtra.extra.amount, baseParentAmt)
              : baseParentAmt;
          } else {
            amt = step?.amount !== undefined && step.amount !== ''
              ? parseEuroAmount(step.amount, tx.amount)
              : parseEuroAmount(tx.amount, 0);
          }

          // Si es hipoteca en mes 1 (carencia solo intereses)
          const loan = !resolvedExtra ? (this.data.finance.loans || []).find(l => l.id === tx.loanId) : null;
          if (loan && (loan.type === 'hipoteca' || loan.isLastBusinessDay) && loan.firstPaymentInterestOnly !== false && month === (loan.startDate?.slice(0, 7) || '2026-10') && override?.amount === undefined) {
            const principal = parseEuroAmount(loan.initialAmount || loan.currentBalance, 432000);
            const annualRate = parseEuroAmount(loan.interestRate, 1.95) / 100;
            amt = Math.round((principal * (annualRate / 12)) * 100) / 100;
          }

          const multiplier = tx.type === 'ingreso' ? 1 : -1;
          const delta = multiplier * (newPaid ? amt : -amt);
          acc.balance = Math.round((Number(acc.balance || 0) + delta) * 100) / 100;
        }
      }
    }

    this.save();
    return this.data.finance.payments[month][txId];
  }

  calculateMonthFinance(monthKey) { // 'YYYY-MM'
    const [yearStr, monthStr] = monthKey.split('-');
    const currentYear = parseInt(yearStr, 10);
    const currentMonthNumber = parseInt(monthStr, 10); // 1 - 12

    // Calendar metadata
    const daysInMonth = new Date(currentYear, currentMonthNumber, 0).getDate();
    // In JavaScript: 0 = Sunday, 1 = Monday... We convert to Monday = 0 ... Sunday = 6 for standard European calendars
    const rawFirstDay = new Date(currentYear, currentMonthNumber - 1, 1).getDay();
    const firstDayOfWeek = (rawFirstDay + 6) % 7; // 0 = Lunes, 6 = Domingo

    const transactions = this.data.finance.transactions || [];
    const overrides = (this.data.finance.overrides || []).filter(o => o.month === monthKey);
    const monthPayments = (this.data.finance.payments && this.data.finance.payments[monthKey]) || {};

    const items = [];

    transactions.forEach(tx => {
      if (!tx.active) return;

      // Filter by start and end date if defined
      const txStartMonth = tx.startDate ? tx.startDate.slice(0, 7) : null;
      const txEndMonth = tx.endDate ? tx.endDate.slice(0, 7) : null;
      if (txStartMonth && monthKey < txStartMonth) return;
      if (txEndMonth && monthKey > txEndMonth) return;

      // Custom active months restriction (e.g. paying car insurance 10 of 12 months)
      if (Array.isArray(tx.activeMonths) && tx.activeMonths.length > 0 && !tx.activeMonths.includes(currentMonthNumber)) {
        return;
      }

      // 1. Determinar si existe un tramo/periodo activo (rateStep) para este mes concreto
      let effectiveAmount = Number(tx.amount) || 0;
      let effectiveFrequency = tx.frequency || 'mensual';
      let effectiveDay = tx.dayOfMonth;
      let effectiveMonthOfYear = tx.monthOfYear;
      let activeRateStep = null;

      if (Array.isArray(tx.rateSteps) && tx.rateSteps.length > 0) {
        const matchingStep = this._getEffectiveRateStep(tx, monthKey);

        if (matchingStep) {
          if (matchingStep.amount !== undefined && matchingStep.amount !== null && matchingStep.amount !== '') {
            effectiveAmount = parseEuroAmount(matchingStep.amount, effectiveAmount);
          }
          if (matchingStep.frequency) {
            effectiveFrequency = matchingStep.frequency;
          }
          if (matchingStep.monthOfYear !== undefined && matchingStep.monthOfYear !== null) {
            effectiveMonthOfYear = Number(matchingStep.monthOfYear);
          }
          if (matchingStep.dayOfMonth !== undefined && matchingStep.dayOfMonth !== null) {
            effectiveDay = Number(matchingStep.dayOfMonth);
          }
          activeRateStep = matchingStep;
        }
      }

      // 2. Comprobar aplicabilidad de la frecuencia efectiva para este mes
      let applies = false;
      if (effectiveFrequency === 'mensual') {
        applies = true;
      } else if (effectiveFrequency === 'trimestral') {
        let baseMonth = effectiveMonthOfYear ? Number(effectiveMonthOfYear) : null;
        if (!baseMonth && tx.startDate) {
          const parts = tx.startDate.split('-');
          if (parts[1]) baseMonth = parseInt(parts[1], 10);
        }
        if (!baseMonth || isNaN(baseMonth)) baseMonth = 1;
        applies = ((currentMonthNumber - baseMonth) % 3 + 3) % 3 === 0;
      } else if (effectiveFrequency === 'semestral') {
        let baseMonth = effectiveMonthOfYear ? Number(effectiveMonthOfYear) : null;
        if (!baseMonth && tx.startDate) {
          const parts = tx.startDate.split('-');
          if (parts[1]) baseMonth = parseInt(parts[1], 10);
        }
        if (!baseMonth || isNaN(baseMonth)) baseMonth = 6;
        applies = ((currentMonthNumber - baseMonth) % 6 + 6) % 6 === 0;
      } else if (effectiveFrequency === 'anual') {
        let annualMonth = effectiveMonthOfYear ? Number(effectiveMonthOfYear) : null;
        if (!annualMonth && tx.startDate) {
          const parts = tx.startDate.split('-');
          if (parts[1]) annualMonth = parseInt(parts[1], 10);
        }
        if (!annualMonth || isNaN(annualMonth)) annualMonth = 1;
        applies = (currentMonthNumber === annualMonth);
      } else if (effectiveFrequency === 'puntual') {
        applies = tx.startDate === monthKey || (tx.startDate && tx.startDate.startsWith(monthKey));
      } else if (effectiveFrequency.startsWith('cada_') || activeRateStep?.intervalMonths) {
        const interval = activeRateStep?.intervalMonths || parseInt(effectiveFrequency.replace(/\D/g, ''), 10) || 1;
        let baseMonth = effectiveMonthOfYear || 1;
        applies = ((currentMonthNumber - baseMonth) % interval + interval) % interval === 0;
      }

      if (applies) {
        const override = overrides.find(o => o.transactionId === tx.id);
        if (override && override.excluded) {
          // Concepto excluido para este mes
          return;
        }
        const paymentInfo = monthPayments[tx.id] || { paid: false, date: null };

        // Comprobar si corresponde a hipoteca bancaria o cuenta específica
        const loan = (this.data.finance.loans || []).find(l => l.id === tx.loanId);
        const isMortgage = loan ? (loan.type === 'hipoteca' || Boolean(loan.isLastBusinessDay)) : (Boolean(tx.isLastBusinessDay) || tx.title?.toLowerCase().includes('hipoteca'));

        let itemDay = Number(effectiveDay) || 1;
        if (override && override.dayOfMonth !== undefined && override.dayOfMonth !== null) {
          itemDay = Number(override.dayOfMonth);
        } else if (isMortgage) {
          // Último día hábil de cada mes (ej: Viernes si termina en sábado/domingo)
          itemDay = getLastBusinessDay(currentYear, currentMonthNumber);
        } else if (effectiveDay) {
          itemDay = Number(effectiveDay);
        } else if (effectiveFrequency === 'puntual' && tx.startDate && tx.startDate.length >= 10) {
          const parts = tx.startDate.split('-');
          if (parts[2]) {
            const parsedDay = parseInt(parts[2], 10);
            if (!isNaN(parsedDay)) itemDay = parsedDay;
          }
        }
        const safeDay = Math.min(Math.max(Math.floor(itemDay) || 1, 1), daysInMonth);

        // Hipoteca: la primera cuota es solo intereses (carencia de amortización)
        let isInterestOnly = false;
        let displayTitle = override ? override.title : tx.title;
        let displayNotes = tx.notes || '';

        if (loan && isMortgage && loan.firstPaymentInterestOnly !== false) {
          const loanStartMonth = loan.startDate ? loan.startDate.slice(0, 7) : '2026-10';
          if (monthKey === loanStartMonth) {
            const principal = parseEuroAmount(loan.initialAmount || loan.currentBalance, 432000);
            const annualRate = parseEuroAmount(loan.interestRate, 1.95) / 100;
            const monthlyRate = annualRate / 12;
            const interestOnly = Math.round((principal * monthlyRate) * 100) / 100; // 702.00 €
            effectiveAmount = override?.amount !== undefined ? Number(override.amount) : interestOnly;
            isInterestOnly = true;
            displayTitle = `${loan.name} (1ª Cuota Solo Intereses)`;
            displayNotes = 'Primera cuota con carencia de amortización (solo intereses bancarios)';
          }
        }

        // Resolución de cuenta bancaria y tarjeta pagadora
        const resolvedAcc = this._resolveAccountForTransaction({
          ...tx,
          title: displayTitle
        });
        const itemAccountId = resolvedAcc.accountId;
        const itemBankName = resolvedAcc.bankName;
        const itemAccountColor = resolvedAcc.accountColor;
        const itemCardId = resolvedAcc.cardId;
        const itemCardName = resolvedAcc.cardName;

        const categories = this.data.finance.categories || [];
        const catName = override ? override.category : tx.category;
        const catObj = categories.find(c => c.name.toLowerCase() === (catName || '').toLowerCase());
        const isRecurring = tx.frequency !== 'puntual';

        items.push({
          id: tx.id,
          title: displayTitle,
          originalAmount: effectiveAmount,
          amount: override ? override.amount : effectiveAmount,
          type: tx.type,
          category: catName || 'General',
          categoryGroup: catObj?.group || 'Varios',
          categoryColor: catObj?.color || '#f59e0b',
          categoryIcon: catObj?.icon || 'Tag',
          frequency: effectiveFrequency,
          isRecurring,
          date: tx.startDate || null,
          dayOfMonth: safeDay,
          isOverridden: Boolean(override),
          overrideId: override ? override.id : null,
          overrideNotes: override ? override.notes : null,
          paid: Boolean(paymentInfo.paid),
          paidDate: paymentInfo.date,
          loanId: tx.loanId || null,
          accountId: itemAccountId,
          bankName: itemBankName,
          accountColor: itemAccountColor,
          cardId: itemCardId,
          cardName: itemCardName,
          paymentMethod: tx.paymentMethod || itemCardName,
          isMortgage,
          isInterestOnlyFirstPayment: isInterestOnly,
          isLastBusinessDay: isMortgage,
          startDate: tx.startDate || null,
          endDate: tx.endDate || null,
          active: tx.active !== false,
          activeMonths: tx.activeMonths || null,
          rateSteps: tx.rateSteps || [],
          activeRateStep,
          notes: displayNotes
        });
      }

      // Generar pagas extras programadas manualmente para esta nómina en este mes
      if (tx.type === 'ingreso' && Array.isArray(tx.extraPays) && tx.extraPays.length > 0) {
        tx.extraPays.forEach((extra, idx) => {
          if (Number(extra.month) === currentMonthNumber) {
            const extraId = `${tx.id}_extra_${extra.id || idx}`;
            const extraOverride = overrides.find(o => o.transactionId === extraId);
            if (extraOverride && extraOverride.excluded) return;

            const extraPaymentInfo = monthPayments[extraId] || { paid: false, date: null };
            let extraDay = extraOverride?.dayOfMonth !== undefined ? Number(extraOverride.dayOfMonth) : (Number(extra.dayOfMonth) || 25);
            const safeExtraDay = Math.min(Math.max(Math.floor(extraDay) || 25, 1), daysInMonth);
            const baseExtraAmt = (extra.amount !== undefined && extra.amount !== null && extra.amount !== '')
              ? parseEuroAmount(extra.amount, effectiveAmount)
              : effectiveAmount;
            const finalExtraAmt = extraOverride?.amount !== undefined ? parseEuroAmount(extraOverride.amount, baseExtraAmt) : baseExtraAmt;

            const extraAccId = tx.accountId || 'acc-sabadell';
            const extraBankName = tx.bank || 'Banco Sabadell';
            const rawExtraTitle = extraOverride?.title || extra.title || 'Paga Extra';
            const ownerSuffix = tx.title && !rawExtraTitle.toLowerCase().includes(tx.title.toLowerCase())
              ? ` · ${tx.title}`
              : '';

            items.push({
              id: extraId,
              parentTxId: tx.id,
              payrollOwner: tx.title,
              extraPayId: extra.id || `extra-${idx}`,
              isExtraPay: true,
              title: `${rawExtraTitle}${ownerSuffix}`,
              rawExtraTitle,
              originalAmount: baseExtraAmt,
              amount: finalExtraAmt,
              type: 'ingreso',
              category: tx.category || 'Nóminas',
              categoryGroup: 'Ingresos',
              categoryColor: '#1B6B4B',
              categoryIcon: 'Sparkles',
              frequency: 'anual',
              isRecurring: false,
              date: `${yearStr}-${monthStr}-${String(safeExtraDay).padStart(2, '0')}`,
              dayOfMonth: safeExtraDay,
              isOverridden: Boolean(extraOverride),
              overrideId: extraOverride ? extraOverride.id : null,
              paid: Boolean(extraPaymentInfo.paid),
              paidDate: extraPaymentInfo.date,
              loanId: null,
              accountId: extraAccId,
              bankName: extraBankName,
              cardName: 'Paga Extra',
              notes: extra.notes || `Paga extra asociada a ${tx.title}`,
              active: true
            });
          }
        });
      }
    });

    // Sort items by day of month
    items.sort((a, b) => a.dayOfMonth - b.dayOfMonth);

    const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

    const totalIncome = round2(items.filter(i => i.type === 'ingreso').reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
    const totalExpenses = round2(items.filter(i => i.type === 'gasto').reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
    const projectedBalance = round2(totalIncome - totalExpenses);

    const paidIncome = round2(items.filter(i => i.type === 'ingreso' && i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
    const paidExpenses = round2(items.filter(i => i.type === 'gasto' && i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
    const currentActualBalance = round2(paidIncome - paidExpenses);

    // Expenses by category & group
    const categories = this.data.finance.categories || [];
    const categoryBreakdown = {};
    const groupBreakdown = {};

    items.filter(i => i.type === 'gasto').forEach(i => {
      categoryBreakdown[i.category] = (categoryBreakdown[i.category] || 0) + (Number(i.amount) || 0);

      const grp = i.categoryGroup || 'Varios';
      if (!groupBreakdown[grp]) {
        groupBreakdown[grp] = { group: grp, amount: 0, count: 0 };
      }
      groupBreakdown[grp].amount += (Number(i.amount) || 0);
      groupBreakdown[grp].count += 1;
    });

    const categoryList = Object.keys(categoryBreakdown).map(cat => {
      const catObj = categories.find(c => c.name.toLowerCase() === cat.toLowerCase());
      const catAmt = round2(categoryBreakdown[cat]);
      return {
        name: cat,
        group: catObj?.group || 'Varios',
        color: catObj?.color || '#f59e0b',
        icon: catObj?.icon || 'Tag',
        amount: catAmt,
        percentage: totalExpenses > 0 ? Math.round((catAmt / totalExpenses) * 100) : 0
      };
    }).sort((a, b) => b.amount - a.amount);

    const groupList = Object.values(groupBreakdown).map(g => {
      const grpAmt = round2(g.amount);
      return {
        ...g,
        amount: grpAmt,
        percentage: totalExpenses > 0 ? Math.round((grpAmt / totalExpenses) * 100) : 0
      };
    }).sort((a, b) => b.amount - a.amount);

    // Date calculations & Upcoming bills forecast
    const today = new Date();
    const isCurrentCalendarMonth = (today.getFullYear() === currentYear && (today.getMonth() + 1) === currentMonthNumber);
    const todayDay = isCurrentCalendarMonth ? today.getDate() : 1;

    const pendingExpenses = items.filter(i => i.type === 'gasto' && !i.paid);
    const pendingExpensesTotal = round2(pendingExpenses.reduce((sum, i) => sum + (Number(i.amount) || 0), 0));

    // Upcoming in next 7 days
    const upcoming7Days = pendingExpenses.filter(i => {
      if (isCurrentCalendarMonth) {
        return i.dayOfMonth >= todayDay && i.dayOfMonth <= (todayDay + 7);
      }
      return true;
    });
    const upcoming7DaysTotal = round2(upcoming7Days.reduce((sum, i) => sum + (Number(i.amount) || 0), 0));

    const recurringExpensesCount = items.filter(i => i.type === 'gasto' && i.isRecurring).length;
    const everydayExpensesCount = items.filter(i => i.type === 'gasto' && !i.isRecurring).length;
    const recurringExpensesTotal = round2(items.filter(i => i.type === 'gasto' && i.isRecurring).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
    const everydayExpensesTotal = round2(items.filter(i => i.type === 'gasto' && !i.isRecurring).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));

    // Build Daily Calendar Map (1 to daysInMonth)
    const dailyBreakdown = {};
    for (let day = 1; day <= daysInMonth; day++) {
      dailyBreakdown[day] = {
        day,
        items: [],
        dayIncome: 0,
        dayExpenses: 0,
        hasPending: false,
        isHeavyBillDay: false
      };
    }

    items.forEach(item => {
      const dayData = dailyBreakdown[item.dayOfMonth];
      if (dayData) {
        dayData.items.push(item);
        if (item.type === 'ingreso') {
          dayData.dayIncome = round2(dayData.dayIncome + (Number(item.amount) || 0));
        } else {
          dayData.dayExpenses = round2(dayData.dayExpenses + (Number(item.amount) || 0));
          if (!item.paid) dayData.hasPending = true;
        }
      }
    });

    // Mark heavy bill days (> 25% of total expenses on a single day)
    Object.values(dailyBreakdown).forEach(d => {
      if (totalExpenses > 0 && d.dayExpenses >= (totalExpenses * 0.25)) {
        d.isHeavyBillDay = true;
      }
    });

    // Desglose y saldos reales de cuentas bancarias y tarjetas asociadas
    const bankAccounts = this.getBankAccounts();
    const defaultAccId = bankAccounts.find(a => a.isDefault)?.id || bankAccounts[0]?.id || 'acc-sabadell';
    const accountsSummary = bankAccounts.map(acc => {
      const accItems = items.filter(i => (i.accountId === acc.id) || (!i.accountId && acc.id === defaultAccId));
      const accIncome = round2(accItems.filter(i => i.type === 'ingreso').reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
      const accExpenses = round2(accItems.filter(i => i.type === 'gasto').reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
      const accPaidExpenses = round2(accItems.filter(i => i.type === 'gasto' && i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
      const accPendingExpenses = round2(accItems.filter(i => i.type === 'gasto' && !i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
      const accPaidIncome = round2(accItems.filter(i => i.type === 'ingreso' && i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
      const accPendingIncome = round2(accItems.filter(i => i.type === 'ingreso' && !i.paid).reduce((sum, i) => sum + (Number(i.amount) || 0), 0));

      const cards = Array.isArray(acc.cards) ? acc.cards : [];
      const cardBreakdown = cards.map((card) => {
        const cardItems = accItems.filter((i) => i.type === 'gasto' && i.cardId === card.id);
        return {
          cardId: card.id,
          name: card.name,
          last4: card.last4,
          owner: card.owner || acc.owner || '',
          spent: round2(cardItems.reduce((s, i) => s + (Number(i.amount) || 0), 0)),
          count: cardItems.length
        };
      });
      const directDebitSpent = round2(
        accItems
          .filter((i) => i.type === 'gasto' && !i.cardId)
          .reduce((s, i) => s + (Number(i.amount) || 0), 0)
      );

      const liveBalance = round2(acc.balance || 0);
      // Previsión de saldo a fin de mes sumando ingresos pendientes y descontando recibos pendientes
      const projectedBalance = round2(liveBalance + accPendingIncome - accPendingExpenses);

      return {
        ...acc,
        monthIncome: accIncome,
        monthExpenses: accExpenses,
        monthPaidExpenses: accPaidExpenses,
        monthPendingExpenses: accPendingExpenses,
        monthPaidIncome: accPaidIncome,
        monthPendingIncome: accPendingIncome,
        projectedBalance,
        cardBreakdown,
        directDebitSpent,
        itemsCount: accItems.length
      };
    });

    const monthTransfers = (this.data.finance?.transfers || [])
      .filter((t) => (t.date || '').startsWith(monthKey))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totalCashBalance = round2(bankAccounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0));
    const totalProjectedCash = round2(accountsSummary.reduce((sum, a) => sum + (Number(a.projectedBalance) || 0), 0));

    // Serie acumulada día a día del mes para gráfico interactivo de flujo de caja
    let runningNet = 0;
    const dailyCashflowSeries = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const d = dailyBreakdown[day];
      runningNet = round2(runningNet + (d.dayIncome || 0) - (d.dayExpenses || 0));
      dailyCashflowSeries.push({
        day,
        label: `${day}`,
        income: d.dayIncome || 0,
        expenses: d.dayExpenses || 0,
        netCumulative: runningNet
      });
    }

    return {
      month: monthKey,
      year: currentYear,
      monthNumber: currentMonthNumber,
      daysInMonth,
      firstDayOfWeek, // 0 = Lunes, 6 = Domingo
      todayDay,
      isCurrentCalendarMonth,
      items,
      dailyBreakdown,
      dailyCashflowSeries,
      totalIncome,
      totalExpenses,
      projectedBalance,
      paidIncome,
      paidExpenses,
      currentActualBalance,
      categoryList,
      groupList,
      pendingExpensesCount: pendingExpenses.length,
      pendingExpensesTotal,
      upcoming7Days,
      upcoming7DaysTotal,
      recurringExpensesCount,
      everydayExpensesCount,
      recurringExpensesTotal,
      everydayExpensesTotal,
      allCategories: categories,
      accountsSummary,
      monthTransfers,
      totalCashBalance,
      totalProjectedCash
    };
  }

  // --- GESTIÓN DE CUENTAS BANCARIAS Y SALDOS MULTI-BANCO ---
  getBankAccounts() {
    if (!this.data.finance) this.data.finance = {};
    if (!Array.isArray(this.data.finance.accounts) || this.data.finance.accounts.length === 0) {
      this.data.finance.accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
      this.save();
    }
    return this.data.finance.accounts;
  }

  addBankAccount(accountData = {}) {
    if (!this.data.finance) this.data.finance = {};
    if (!Array.isArray(this.data.finance.accounts)) {
      this.data.finance.accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
    }
    const newAcc = {
      id: accountData.id || `acc-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      name: (accountData.name || 'Nueva Cuenta').trim(),
      bank: (accountData.bank || accountData.name || 'Banco').trim(),
      owner: (accountData.owner || '').trim(),
      type: accountData.type || 'corriente',
      tag: (accountData.tag || '').trim(),
      iban: (accountData.iban || '').trim(),
      parentAccountId: accountData.parentAccountId || null,
      notes: (accountData.notes || '').trim(),
      color: accountData.color || '#0084C9',
      icon: accountData.icon || 'CreditCard',
      balance: parseEuroAmount(accountData.balance, 0),
      isDefault: Boolean(accountData.isDefault),
      cards: Array.isArray(accountData.cards) ? accountData.cards : []
    };
    if (newAcc.isDefault) {
      this.data.finance.accounts.forEach(a => { a.isDefault = false; });
    }
    this.data.finance.accounts.push(newAcc);
    this.save();
    return newAcc;
  }

  updateBankAccount(id, updates = {}) {
    const accounts = this.getBankAccounts();
    const acc = accounts.find(a => a.id === id);
    if (!acc) throw new Error(`Cuenta bancaria ${id} no encontrada`);
    if (updates.name !== undefined) acc.name = String(updates.name).trim();
    if (updates.bank !== undefined) acc.bank = String(updates.bank).trim();
    if (updates.owner !== undefined) acc.owner = String(updates.owner).trim();
    if (updates.type !== undefined) acc.type = updates.type;
    if (updates.tag !== undefined) acc.tag = String(updates.tag).trim();
    if (updates.iban !== undefined) acc.iban = String(updates.iban).trim();
    if (updates.parentAccountId !== undefined) acc.parentAccountId = updates.parentAccountId || null;
    if (updates.notes !== undefined) acc.notes = String(updates.notes).trim();
    if (updates.color !== undefined) acc.color = updates.color;
    if (updates.icon !== undefined) acc.icon = updates.icon;
    if (updates.balance !== undefined) acc.balance = parseEuroAmount(updates.balance, acc.balance);
    if (updates.cards !== undefined && Array.isArray(updates.cards)) {
      acc.cards = updates.cards.map((c, idx) => ({
        id: c.id || `card-${id}-${Date.now()}-${idx}`,
        name: String(c.name || 'Tarjeta').trim(),
        last4: String(c.last4 || '').trim(),
        owner: String(c.owner || acc.owner || '').trim(),
        type: c.type || 'debito',
        isApplePay: Boolean(c.isApplePay)
      }));
    }
    if (updates.isDefault !== undefined) {
      if (updates.isDefault) {
        accounts.forEach(a => { a.isDefault = (a.id === id); });
      } else {
        acc.isDefault = false;
      }
    }
    this.save();
    return acc;
  }

  adjustBankAccountBalance(id, { delta, balance, reason } = {}) {
    const accounts = this.getBankAccounts();
    const acc = accounts.find(a => a.id === id);
    if (!acc) throw new Error(`Cuenta bancaria ${id} no encontrada`);
    const prevBalance = Number(acc.balance || 0);
    let nextBalance = prevBalance;

    if (delta !== undefined && delta !== null && delta !== '') {
      const cleanDelta = parseEuroAmount(delta, 0);
      nextBalance = Math.round((prevBalance + cleanDelta) * 100) / 100;
    } else if (balance !== undefined && balance !== null && balance !== '') {
      nextBalance = parseEuroAmount(balance, prevBalance);
    }

    acc.balance = nextBalance;
    if (!Array.isArray(this.data.finance.accountAdjustments)) {
      this.data.finance.accountAdjustments = [];
    }
    this.data.finance.accountAdjustments.unshift({
      id: `adj-${Date.now()}`,
      accountId: id,
      accountName: acc.name,
      prevBalance,
      newBalance: nextBalance,
      delta: Math.round((nextBalance - prevBalance) * 100) / 100,
      reason: (reason || 'Ajuste manual').trim(),
      date: getLocalISODate(),
      createdAt: new Date().toISOString()
    });
    if (this.data.finance.accountAdjustments.length > 100) {
      this.data.finance.accountAdjustments = this.data.finance.accountAdjustments.slice(0, 100);
    }
    this.save();
    return acc;
  }

  deleteBankAccount(id) {
    if (!this.data.finance?.accounts) return { success: true };
    if (this.data.finance.accounts.length <= 1) {
      throw new Error('Debe quedar al menos una cuenta bancaria activa.');
    }
    this.data.finance.accounts = this.data.finance.accounts.filter(a => a.id !== id);
    const fallback = this.data.finance.accounts.find(a => a.isDefault) || this.data.finance.accounts[0];
    if (fallback && !this.data.finance.accounts.some(a => a.isDefault)) {
      fallback.isDefault = true;
    }
    if (fallback) {
      (this.data.finance.transactions || []).forEach(t => {
        if (t.accountId === id) {
          t.accountId = fallback.id;
          t.bank = fallback.name;
          t.cardId = null;
        }
      });
    }
    this.save();
    return { success: true, id };
  }

  getAccountTransfers(limit = 50) {
    const list = Array.isArray(this.data.finance?.transfers) ? this.data.finance.transfers : [];
    return [...list]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, limit);
  }

  transferBetweenAccounts({ fromAccountId, toAccountId, amount, concept, date }) {
    const numAmount = parseEuroAmount(amount, 0);
    if (numAmount <= 0) throw new Error('El importe a transferir debe ser mayor a 0');
    if (fromAccountId === toAccountId) throw new Error('La cuenta de origen y destino no pueden ser la misma');

    const accounts = this.getBankAccounts();
    const fromAcc = accounts.find(a => a.id === fromAccountId);
    const toAcc = accounts.find(a => a.id === toAccountId);

    if (!fromAcc) throw new Error('Cuenta de origen no encontrada');
    if (!toAcc) throw new Error('Cuenta de destino no encontrada');

    fromAcc.balance = Math.round((Number(fromAcc.balance || 0) - numAmount) * 100) / 100;
    toAcc.balance = Math.round((Number(toAcc.balance || 0) + numAmount) * 100) / 100;

    if (!Array.isArray(this.data.finance.transfers)) {
      this.data.finance.transfers = [];
    }
    const transferRecord = {
      id: `trf-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      date: (date || getLocalISODate()).slice(0, 10),
      fromAccountId: fromAcc.id,
      fromName: fromAcc.name,
      toAccountId: toAcc.id,
      toName: toAcc.name,
      amount: numAmount,
      concept: (concept || 'Traspaso entre cuentas').trim(),
      createdAt: new Date().toISOString()
    };
    this.data.finance.transfers.unshift(transferRecord);

    this.save();
    return {
      success: true,
      transfer: transferRecord,
      amount: numAmount,
      concept: transferRecord.concept,
      from: { id: fromAcc.id, name: fromAcc.name, balance: fromAcc.balance },
      to: { id: toAcc.id, name: toAcc.name, balance: toAcc.balance }
    };
  }

  // --- LONG-TERM PROJECTIONS ENGINE (1 TO 30 YEARS) ---
  calculateLongTermProjection({
    yearsCount = 10,
    startYear = new Date().getFullYear(),
    inflationRate = 2.5,
    salaryGrowthRate = 2.0,
    initialNetWorth = 15000,
    monthlyExtraSavings = 0
  } = {}) {
    const years = Math.min(Math.max(parseInt(yearsCount, 10) || 10, 1), 30);
    const inflation = parseFloat(inflationRate) / 100;
    const salaryGrowth = parseFloat(salaryGrowthRate) / 100;
    const extraSavings = parseFloat(monthlyExtraSavings) || 0;

    const transactions = (this.data.finance.transactions || []).filter(t => t.active);
    const loans = this.data.finance.loans || [];
    const goals = this.data.finance.goals || [];

    const yearlyData = [];
    let runningNetWorth = parseFloat(initialNetWorth) || 0;
    const milestones = [];

    // Track active loans ending years
    loans.forEach(loan => {
      if (loan.endDate) {
        const endY = parseInt(loan.endDate.slice(0, 4), 10);
        if (endY >= startYear && endY <= startYear + years) {
          milestones.push({
            year: endY,
            type: 'loan_finished',
            title: `Fin de ${loan.name}`,
            description: `Se libera la cuota mensual de ${loan.monthlyPayment}€/mes (+${Math.round(loan.monthlyPayment * 12)}€ anuales).`,
            amount: loan.monthlyPayment
          });
        }
      }
    });

    // Track goals reaching target
    goals.forEach(goal => {
      if (goal.deadline) {
        const goalY = parseInt(goal.deadline.slice(0, 4), 10);
        if (goalY >= startYear && goalY <= startYear + years) {
          milestones.push({
            year: goalY,
            type: 'goal_target',
            title: `Meta Objetivo: ${goal.title}`,
            description: `Fecha objetivo fijada para alcanzar ${goal.targetAmount}€.`,
            amount: goal.targetAmount
          });
        }
      }
    });

    for (let i = 0; i < years; i++) {
      const year = startYear + i;
      let annualIncome = 0;
      let annualFixedExpenses = 0;
      let annualDiscretionaryExpenses = 0;
      let annualDebtPayments = 0;

      // Compound growth factors
      const incomeGrowthFactor = Math.pow(1 + salaryGrowth, i);
      const inflationFactor = Math.pow(1 + inflation, i);

      // Iterate over 12 months for this year
      for (let m = 1; m <= 12; m++) {
        const monthKey = `${year}-${String(m).padStart(2, '0')}`;

        transactions.forEach(tx => {
          const txStartMonth = tx.startDate ? tx.startDate.slice(0, 7) : null;
          const txEndMonth = tx.endDate ? tx.endDate.slice(0, 7) : null;
          if (txStartMonth && monthKey < txStartMonth) return;
          if (txEndMonth && monthKey > txEndMonth) return;
          if (Array.isArray(tx.activeMonths) && tx.activeMonths.length > 0 && !tx.activeMonths.includes(m)) return;

          let applies = false;
          if (tx.frequency === 'mensual') applies = true;
          else if (tx.frequency === 'trimestral') applies = (m % 3 === 0);
          else if (tx.frequency === 'semestral') applies = (m === 6 || m === 12);
          else if (tx.frequency === 'anual') applies = (tx.monthOfYear ? tx.monthOfYear === m : m === 1);
          else if (tx.frequency === 'puntual') applies = (tx.startDate === monthKey || (tx.startDate && tx.startDate.startsWith(monthKey)));

          if (!applies) return;

          let baseAmount = tx.amount;
          if (Array.isArray(tx.rateSteps) && tx.rateSteps.length > 0) {
            const matchingStep = tx.rateSteps.find(step => {
              const stepStart = step.startDate ? step.startDate.slice(0, 7) : null;
              const stepEnd = step.endDate ? step.endDate.slice(0, 7) : null;
              if (stepStart && monthKey < stepStart) return false;
              if (stepEnd && monthKey > stepEnd) return false;
              return true;
            });
            if (matchingStep && matchingStep.amount !== undefined && matchingStep.amount !== null) {
              baseAmount = Number(matchingStep.amount) || 0;
            }
          }

          if (tx.type === 'ingreso') {
            // Apply salary growth if category is Sueldo/Freelance or transaction has yearlyIncreasePct
            const growth = tx.yearlyIncreasePct ? Math.pow(1 + (tx.yearlyIncreasePct / 100), i) : incomeGrowthFactor;
            annualIncome += baseAmount * growth;
          } else {
            if (tx.loanId) {
              // Fixed debt payments don't inflate if fixed rate
              annualDebtPayments += baseAmount;
            } else if (tx.category === 'Vivienda' || tx.category === 'Suministros' || tx.category === 'Seguros' || tx.category === 'Impuestos') {
              const growth = tx.yearlyIncreasePct ? Math.pow(1 + (tx.yearlyIncreasePct / 100), i) : inflationFactor;
              annualFixedExpenses += baseAmount * growth;
            } else {
              const growth = tx.yearlyIncreasePct ? Math.pow(1 + (tx.yearlyIncreasePct / 100), i) : inflationFactor;
              annualDiscretionaryExpenses += baseAmount * growth;
            }
          }
        });

        // Add monthly extra savings if configured
        annualIncome += extraSavings;
      }

      const totalExpenses = annualFixedExpenses + annualDiscretionaryExpenses + annualDebtPayments;
      const netSavings = annualIncome - totalExpenses;
      runningNetWorth += netSavings;

      // Calculate compound investment value assuming 4% real return on accumulated wealth
      const investmentGrowth = runningNetWorth > 0 ? runningNetWorth * 0.035 : 0;
      const wealthWithInvestment = runningNetWorth + investmentGrowth;

      yearlyData.push({
        year,
        yearLabel: `${year}`,
        income: Math.round(annualIncome),
        expenses: Math.round(totalExpenses),
        fixedExpenses: Math.round(annualFixedExpenses),
        discretionaryExpenses: Math.round(annualDiscretionaryExpenses),
        debtPayments: Math.round(annualDebtPayments),
        netSavings: Math.round(netSavings),
        savingsRate: annualIncome > 0 ? Math.round((netSavings / annualIncome) * 100) : 0,
        netWorth: Math.round(runningNetWorth),
        wealthWithInvestment: Math.round(wealthWithInvestment)
      });
    }

    return {
      projectionYears: years,
      startYear,
      endYear: startYear + years - 1,
      inflationRatePercent: inflation * 100,
      salaryGrowthPercent: salaryGrowth * 100,
      initialNetWorth,
      finalProjectedNetWorth: yearlyData[yearlyData.length - 1]?.netWorth || 0,
      finalProjectedWithInvestment: yearlyData[yearlyData.length - 1]?.wealthWithInvestment || 0,
      yearlyData,
      milestones
    };
  }

  // --- LOANS & MORTGAGES ---
  getLoans() {
    return (this.data.finance.loans || []).map(loan => {
      const isFamily = Boolean(loan.isFamilyLoan || loan.type === 'familiar');
      const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];
      const totalAmortized = repayments.reduce((s, r) => s + (Number(r.amount) || 0), 0);

      let currentBal = loan.currentBalance !== undefined
        ? Number(loan.currentBalance)
        : Math.max(0, (Number(loan.initialAmount) || 0) - totalAmortized);

      const remainingMonths = loan.endDate ? this.calculateMonthsBetween(getLocalMonthKey(), loan.endDate) : 0;
      const paidMonths = ((loan.termYears || 0) * 12) - Math.max(remainingMonths, 0);
      const totalPaidSoFar = (Number(loan.initialAmount) || 0) - currentBal;
      const progress = loan.initialAmount > 0
        ? Math.min(100, Math.max(0, Math.round((totalPaidSoFar / loan.initialAmount) * 100)))
        : 0;

      return {
        ...loan,
        isFamilyLoan: isFamily,
        repayments,
        totalAmortized,
        currentBalance: currentBal,
        remainingMonths: Math.max(0, remainingMonths),
        paidMonths: Math.max(0, paidMonths),
        progressPercent: progress,
        totalPaidSoFar
      };
    });
  }

  calculateMonthsBetween(startKey, endKey) {
    const [y1, m1] = startKey.split('-').map(Number);
    const [y2, m2] = endKey.split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1);
  }

  addLoan(loan) {
    const isFamily = Boolean(loan.isFamilyLoan || loan.type === 'familiar');
    const newLoan = {
      id: `loan-${Date.now()}`,
      name: loan.name || (isFamily ? 'Préstamo Padres / Familia' : 'Nuevo Préstamo'),
      type: loan.type || (isFamily ? 'familiar' : 'personal'),
      isFamilyLoan: isFamily,
      bank: loan.bank || (isFamily ? 'Padres / Familia' : ''),
      initialAmount: parseEuroAmount(loan.initialAmount, 0),
      currentBalance: parseEuroAmount(loan.currentBalance !== undefined ? loan.currentBalance : loan.initialAmount, 0),
      interestRate: isFamily ? 0 : parseEuroAmount(loan.interestRate, 0),
      interestType: loan.interestType || 'fijo',
      monthlyPayment: isFamily ? 0 : parseEuroAmount(loan.monthlyPayment, 0),
      startDate: loan.startDate || getLocalMonthKey(),
      endDate: isFamily ? null : (loan.endDate || null),
      termYears: isFamily ? null : (Number(loan.termYears) || 5),
      propertyValue: loan.propertyValue ? parseEuroAmount(loan.propertyValue, 0) : null,
      notes: loan.notes || '',
      repayments: Array.isArray(loan.repayments) ? loan.repayments : [],
      status: loan.status || 'activo'
    };

    if (!this.data.finance.loans) this.data.finance.loans = [];
    this.data.finance.loans.push(newLoan);

    // Auto-create a recurring transaction if requested and has monthlyPayment
    if (loan.autoCreateTransaction !== false && newLoan.monthlyPayment > 0 && !isFamily) {
      this.addFinanceTransaction({
        title: `Cuota ${newLoan.name}`,
        amount: newLoan.monthlyPayment,
        type: 'gasto',
        category: newLoan.type === 'hipoteca' ? 'Vivienda' : (newLoan.type === 'coche' ? 'Vehículo' : 'General'),
        frequency: 'mensual',
        dayOfMonth: loan.dayOfMonth || 1,
        startDate: newLoan.startDate,
        endDate: newLoan.endDate,
        loanId: newLoan.id,
        isIndefinite: false
      });
    }

    this.save();
    return newLoan;
  }

  addLoanRepayment(loanId, { amount, date, notes, registerExpense = false }) {
    const loan = (this.data.finance.loans || []).find(l => l.id === loanId);
    if (!loan) throw new Error('Préstamo no encontrado');
    const cleanAmount = parseEuroAmount(amount, 0);
    if (cleanAmount <= 0) throw new Error('El importe debe ser mayor a 0');
    const cleanDate = date || getLocalISODate();

    if (!Array.isArray(loan.repayments)) loan.repayments = [];
    const rep = {
      id: `rep-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      amount: cleanAmount,
      date: cleanDate,
      notes: notes || 'Devolución / Pago extraordinario',
      createdAt: new Date().toISOString()
    };
    loan.repayments.push(rep);

    // Descontar del capital pendiente
    const prevBalance = loan.currentBalance !== undefined ? Number(loan.currentBalance) : Number(loan.initialAmount);
    loan.currentBalance = Math.max(0, prevBalance - cleanAmount);
    loan.totalAmortized = (Number(loan.totalAmortized) || 0) + cleanAmount;

    // Si el usuario seleccionó computar como gasto del mes para descontarlo del dinero de la cuenta:
    if (registerExpense) {
      this.addPunctualExpenseShortcut({
        titulo: `Pago / Devolución ${loan.name}`,
        importe: cleanAmount,
        categoria: loan.type === 'hipoteca' ? 'Vivienda' : 'Préstamos',
        fecha: cleanDate,
        metodo_pago: 'Transferencia',
        notas: notes ? `[Amortización] ${notes}` : '[Amortización de préstamo]',
        origen: 'prestamo_devolucion',
        pagado: true
      });
    }

    this.save();
    return { success: true, loan, repayment: rep };
  }

  deleteLoanRepayment(loanId, repaymentId) {
    const loan = (this.data.finance.loans || []).find(l => l.id === loanId);
    if (!loan) throw new Error('Préstamo no encontrado');
    if (!Array.isArray(loan.repayments)) return { success: true };

    const rep = loan.repayments.find(r => r.id === repaymentId);
    if (rep) {
      loan.currentBalance = (Number(loan.currentBalance) || 0) + Number(rep.amount);
      loan.totalAmortized = Math.max(0, (Number(loan.totalAmortized) || 0) - Number(rep.amount));
      loan.repayments = loan.repayments.filter(r => r.id !== repaymentId);
      this.save();
    }
    return { success: true, loan };
  }

  updateLoan(id, updates) {
    const loan = (this.data.finance.loans || []).find(l => l.id === id);
    if (loan) {
      if (updates.name !== undefined) loan.name = updates.name;
      if (updates.type !== undefined) loan.type = updates.type;
      if (updates.bank !== undefined) loan.bank = updates.bank;
      if (updates.initialAmount !== undefined) loan.initialAmount = parseEuroAmount(updates.initialAmount, loan.initialAmount);
      if (updates.currentBalance !== undefined) loan.currentBalance = parseEuroAmount(updates.currentBalance, loan.currentBalance);
      if (updates.interestRate !== undefined) loan.interestRate = parseEuroAmount(updates.interestRate, loan.interestRate);
      if (updates.interestType !== undefined) loan.interestType = updates.interestType;
      if (updates.monthlyPayment !== undefined) loan.monthlyPayment = parseEuroAmount(updates.monthlyPayment, loan.monthlyPayment);
      if (updates.termYears !== undefined) loan.termYears = Number(updates.termYears);
      if (updates.propertyValue !== undefined) loan.propertyValue = parseEuroAmount(updates.propertyValue, loan.propertyValue);
      if (updates.dayOfMonth !== undefined) loan.dayOfMonth = Number(updates.dayOfMonth) || 1;
      if (updates.startDate !== undefined) loan.startDate = updates.startDate;
      if (updates.endDate !== undefined) loan.endDate = updates.endDate || null;
      if (updates.notes !== undefined) loan.notes = updates.notes;
      if (updates.isFamilyLoan !== undefined) loan.isFamilyLoan = Boolean(updates.isFamilyLoan);

      Object.assign(loan, updates);

      const isFamily = Boolean(loan.isFamilyLoan || loan.type === 'familiar');

      // Sincronizar o vincular la transacción en el calendario
      let linkedTx = (this.data.finance.transactions || []).find(t => t.loanId === id);
      if (!linkedTx) {
        linkedTx = (this.data.finance.transactions || []).find(t =>
          (!t.loanId || t.loanId === 'null') &&
          t.type === 'gasto' &&
          (t.title?.toLowerCase().includes('hipoteca') || t.title?.toLowerCase().includes('préstamo') || t.title?.toLowerCase().includes('prestamo'))
        );
        if (linkedTx) {
          linkedTx.loanId = id;
        }
      }

      if (linkedTx) {
        if (updates.name) {
          linkedTx.title = updates.name.toLowerCase().startsWith('cuota') ? updates.name : `Cuota ${updates.name}`;
        }
        if (updates.monthlyPayment !== undefined) linkedTx.amount = parseEuroAmount(updates.monthlyPayment, linkedTx.amount);
        if (updates.dayOfMonth !== undefined) linkedTx.dayOfMonth = Number(updates.dayOfMonth) || 1;
        if (updates.startDate !== undefined) linkedTx.startDate = updates.startDate;
        if (updates.endDate !== undefined) linkedTx.endDate = updates.endDate || null;
        linkedTx.category = (loan.type === 'hipoteca' ? 'Vivienda' : (loan.type === 'coche' ? 'Vehículo' : 'Préstamos'));
        if (isFamily && (Number(loan.monthlyPayment) === 0 || !loan.monthlyPayment)) {
          linkedTx.active = false;
        } else {
          linkedTx.active = true;
        }
      } else if (!isFamily && Number(loan.monthlyPayment) > 0) {
        this.addFinanceTransaction({
          title: `Cuota ${loan.name}`,
          amount: Number(loan.monthlyPayment),
          type: 'gasto',
          category: loan.type === 'hipoteca' ? 'Vivienda' : (loan.type === 'coche' ? 'Vehículo' : 'Préstamos'),
          frequency: 'mensual',
          dayOfMonth: Number(loan.dayOfMonth) || 1,
          startDate: loan.startDate || getLocalMonthKey(),
          endDate: loan.endDate || null,
          loanId: loan.id,
          isIndefinite: !loan.endDate
        });
      }

      this.save();
    }
    return loan;
  }

  deleteLoan(id) {
    this.data.finance.loans = (this.data.finance.loans || []).filter(l => l.id !== id);
    // Also remove recurring transactions generated for this loan
    this.data.finance.transactions = (this.data.finance.transactions || []).filter(t => t.loanId !== id);
    this.save();
    return { success: true, id };
  }

  simulateLoanAmortization(id, extraAmount, mode = 'reduce_term') {
    const loan = (this.data.finance.loans || []).find(l => l.id === id);
    if (!loan) throw new Error('Préstamo no encontrado');

    const principal = parseEuroAmount(loan.currentBalance, 0);
    const annualRate = parseEuroAmount(loan.interestRate, 0) / 100;
    const monthlyRate = annualRate / 12;
    const currentPayment = parseEuroAmount(loan.monthlyPayment, 0);
    const extra = parseEuroAmount(extraAmount, 0);

    if (extra <= 0 || extra >= principal) {
      throw new Error('El importe extraordinario debe ser mayor que 0 y menor que el capital pendiente');
    }

    const newPrincipal = principal - extra;

    if (mode === 'reduce_term') {
      if (currentPayment <= 0) {
        throw new Error('El préstamo debe tener una cuota mensual mayor que 0 para simular la reducción de plazo');
      }

      let monthsRemaining = 0;
      let balance = newPrincipal;
      let totalInterestNew = 0;

      if (monthlyRate === 0) {
        monthsRemaining = Math.ceil(newPrincipal / currentPayment);
        const baseMonths = Math.ceil(principal / currentPayment);
        const monthsSaved = Math.max(0, baseMonths - monthsRemaining);
        return {
          mode: 'reduce_term',
          extraAmount: extra,
          originalBalance: principal,
          newBalance: newPrincipal,
          currentMonthlyPayment: currentPayment,
          newMonthlyPayment: currentPayment,
          originalRemainingMonths: baseMonths,
          newRemainingMonths: monthsRemaining,
          monthsSaved,
          yearsSaved: (monthsSaved / 12).toFixed(1),
          interestSaved: 0
        };
      }

      while (balance > 0 && monthsRemaining < 600) {
        const interest = balance * monthlyRate;
        const principalPaid = currentPayment - interest;
        if (principalPaid <= 0) break;
        totalInterestNew += interest;
        balance -= principalPaid;
        monthsRemaining++;
      }

      // Calculate baseline remaining months without extra
      let baseMonths = 0;
      let baseBalance = principal;
      let totalInterestBase = 0;
      while (baseBalance > 0 && baseMonths < 600) {
        const interest = baseBalance * monthlyRate;
        const principalPaid = currentPayment - interest;
        if (principalPaid <= 0) break;
        totalInterestBase += interest;
        baseBalance -= principalPaid;
        baseMonths++;
      }

      const monthsSaved = Math.max(0, baseMonths - monthsRemaining);
      const interestSaved = Math.max(0, totalInterestBase - totalInterestNew);

      return {
        mode: 'reduce_term',
        extraAmount: extra,
        originalBalance: principal,
        newBalance: newPrincipal,
        currentMonthlyPayment: currentPayment,
        newMonthlyPayment: currentPayment,
        originalRemainingMonths: baseMonths,
        newRemainingMonths: monthsRemaining,
        monthsSaved,
        yearsSaved: (monthsSaved / 12).toFixed(1),
        interestSaved: Math.round(interestSaved)
      };
    } else {
      // mode === 'reduce_payment' (reduces monthly payment keeping remaining term)
      const remainingMonths = loan.endDate
        ? this.calculateMonthsBetween(getLocalMonthKey(), loan.endDate)
        : ((Number(loan.termYears) || 5) * 12);
      const n = Math.max(remainingMonths || 1, 1);

      const newMonthlyPayment = monthlyRate > 0
        ? (newPrincipal * (monthlyRate * Math.pow(1 + monthlyRate, n))) / (Math.pow(1 + monthlyRate, n) - 1)
        : newPrincipal / n;

      const monthlySavings = Math.max(0, currentPayment - newMonthlyPayment);
      const totalSavingsOverTerm = monthlySavings * n;

      return {
        mode: 'reduce_payment',
        extraAmount: extra,
        originalBalance: principal,
        newBalance: newPrincipal,
        originalMonthlyPayment: currentPayment,
        newMonthlyPayment: Math.round(newMonthlyPayment * 100) / 100,
        monthlySavings: Math.round(monthlySavings * 100) / 100,
        totalSavingsOverTerm: Math.round(totalSavingsOverTerm),
        remainingMonths: n
      };
    }
  }

  // --- SAVINGS GOALS ---
  getGoals() {
    return (this.data.finance.goals || []).map(goal => {
      const remainingAmount = Math.max(0, goal.targetAmount - goal.currentAmount);
      const progress = goal.targetAmount > 0 ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100)) : 0;

      let monthsToDeadline = 12;
      if (goal.deadline) {
        monthsToDeadline = Math.max(1, this.calculateMonthsBetween(getLocalMonthKey(), goal.deadline));
      }
      const suggestedMonthlySavings = Math.round((remainingAmount / monthsToDeadline) * 100) / 100;

      return {
        ...goal,
        remainingAmount,
        progressPercent: progress,
        monthsToDeadline,
        suggestedMonthlySavings
      };
    });
  }

  addGoal(goal) {
    const newGoal = {
      id: `goal-${Date.now()}`,
      title: goal.title || 'Nueva Meta',
      category: goal.category || 'Ahorro',
      targetAmount: Number(goal.targetAmount) || 1000,
      currentAmount: Number(goal.currentAmount) || 0,
      deadline: goal.deadline || null,
      monthlyContribution: Number(goal.monthlyContribution) || 0,
      color: goal.color || 'emerald',
      icon: goal.icon || 'TrendingUp',
      notes: goal.notes || ''
    };
    if (!this.data.finance.goals) this.data.finance.goals = [];
    this.data.finance.goals.push(newGoal);
    this.save();
    return newGoal;
  }

  updateGoal(id, updates) {
    const goal = (this.data.finance.goals || []).find(g => g.id === id);
    if (goal) {
      if (updates.targetAmount !== undefined) updates.targetAmount = Number(updates.targetAmount);
      if (updates.currentAmount !== undefined) updates.currentAmount = Number(updates.currentAmount);
      if (updates.monthlyContribution !== undefined) updates.monthlyContribution = Number(updates.monthlyContribution);
      Object.assign(goal, updates);
      this.save();
    }
    return goal;
  }

  deleteGoal(id) {
    this.data.finance.goals = (this.data.finance.goals || []).filter(g => g.id !== id);
    this.save();
    return { success: true, id };
  }

  contributeGoal(id, amount) {
    const goal = (this.data.finance.goals || []).find(g => g.id === id);
    if (!goal) throw new Error('Meta no encontrada');

    goal.currentAmount = Math.max(0, (Number(goal.currentAmount) || 0) + Number(amount));
    this.save();
    return goal;
  }

  // --- DOMOTICS (ROOMS, DEVICES, SCENES & EWELINK/HA) ---
  getDomotics() {
    return this.data.domotics;
  }

  updateDevice(id, updates) {
    const device = this.data.domotics.devices.find(d => d.id === id);
    if (device) {
      Object.assign(device, updates);
      this.save({ syncFinanceRelational: false });
    }
    return device;
  }

  toggleDeviceState(id) {
    const device = this.data.domotics.devices.find(d => d.id === id);
    if (device) {
      device.state = !device.state;
      this.save({ syncFinanceRelational: false });
    }
    return device;
  }

  activateScene(sceneId) {
    const scene = this.data.domotics.scenes.find(s => s.id === sceneId);
    if (!scene) return null;

    // Toggle scenes
    this.data.domotics.scenes.forEach(s => { s.active = (s.id === sceneId); });

    // Apply specific scene automation
    if (sceneId === 'sc-1') { // Cine
      this.data.domotics.devices.forEach(d => {
        if (d.roomId === 'salon' && d.type === 'light') { d.state = true; d.brightness = 20; }
        if (d.type === 'blind') { d.state = true; d.position = 0; }
      });
    } else if (sceneId === 'sc-2') { // Buenos Dias
      this.data.domotics.devices.forEach(d => {
        if (d.type === 'blind') { d.state = true; d.position = 100; }
        if (d.id === 'dev-5') { d.state = true; } // Cafetera
        if (d.roomId === 'cocina') { d.state = true; }
      });
    } else if (sceneId === 'sc-3') { // Salir de casa
      this.data.domotics.devices.forEach(d => {
        if (d.type !== 'climate') { d.state = false; }
      });
    } else if (sceneId === 'sc-4') { // Modo Noche
      this.data.domotics.devices.forEach(d => {
        if (d.roomId !== 'dormitorio') { d.state = false; }
        if (d.id === 'dev-6') { d.state = true; d.brightness = 15; }
        if (d.type === 'blind') { d.position = 0; }
      });
    }

    this.save({ syncFinanceRelational: false });
    return { success: true, scene, devices: this.data.domotics.devices };
  }

  updateConnectorConfig(type, config) {
    if (!this.data.domotics.connectors[type]) {
      this.data.domotics.connectors[type] = {};
    }
    Object.assign(this.data.domotics.connectors[type], config, {
      configured: true,
      lastSync: new Date().toISOString()
    });
    this.save({ syncFinanceRelational: false });
    return this.data.domotics.connectors[type];
  }

  syncDomoticDevices(connectorType = 'ewelink') {
    // Simulates or initiates real device discovery from eWeLink / Home Assistant
    const connector = this.data.domotics.connectors[connectorType];
    if (connector) {
      connector.lastSync = new Date().toISOString();
      connector.status = 'connected';
    }

    // Add / Refresh synced devices with simulated telemetry
    const now = new Date().toISOString();
    this.data.domotics.devices.forEach(d => {
      if (d.connector === connectorType) {
        d.lastSync = now;
      }
    });

    this.save({ syncFinanceRelational: false });
    return {
      success: true,
      connectorType,
      syncedDevicesCount: this.data.domotics.devices.length,
      devices: this.data.domotics.devices,
      timestamp: now
    };
  }

  // --- DOCUMENTS & WARRANTIES ---
  getDocuments() {
    const today = new Date();
    return (this.data.documents || []).map(doc => {
      let status = 'ok';
      let daysRemaining = null;

      if (doc.warrantyExpiryDate) {
        const expiry = new Date(doc.warrantyExpiryDate);
        daysRemaining = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
        if (daysRemaining <= 0) {
          status = 'expired';
        } else if (daysRemaining <= 30) {
          status = 'critical';
        } else if (daysRemaining <= 90) {
          status = 'warning';
        } else {
          status = 'ok';
        }
      }

      return {
        ...doc,
        status,
        daysRemaining
      };
    });
  }

  addDocument(doc) {
    const newDoc = {
      id: `doc-${Date.now()}`,
      title: doc.title,
      category: doc.category || 'Garantías',
      issuer: doc.issuer || '',
      modelOrPolicy: doc.modelOrPolicy || '',
      purchaseDate: doc.purchaseDate || getLocalISODate(),
      warrantyExpiryDate: doc.warrantyExpiryDate || null,
      notes: doc.notes || '',
      fileUrl: doc.fileUrl || null,
      fileName: doc.fileName || null,
      fileType: doc.fileType || 'application/pdf',
      fileSize: doc.fileSize || '0 KB',
      tags: Array.isArray(doc.tags) ? doc.tags : (doc.tags ? doc.tags.split(',').map(t => t.trim()) : []),
      createdAt: new Date().toISOString()
    };

    if (!this.data.documents) this.data.documents = [];
    this.data.documents.unshift(newDoc);
    this.save({ syncFinanceRelational: false });
    return newDoc;
  }

  updateDocument(id, updates) {
    const doc = this.data.documents.find(d => d.id === id);
    if (doc) {
      if (typeof updates.tags === 'string') {
        updates.tags = updates.tags.split(',').map(t => t.trim());
      }
      Object.assign(doc, updates);
      this.save({ syncFinanceRelational: false });
    }
    return doc;
  }

  deleteDocument(id) {
    this.data.documents = this.data.documents.filter(d => d.id !== id);
    this.save({ syncFinanceRelational: false });
    return { success: true, id };
  }
}

export const db = new Database();
