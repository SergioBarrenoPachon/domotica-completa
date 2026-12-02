import { db, getLocalISODate, getLocalMonthKey, parseEuroAmount } from '../db/database.js';
import { logSecurityEvent } from './securityLogger.js';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_TOOL_ROUNDS = 8;

const WRITE_TOOLS = new Set([
  'add_expense_or_income',
  'update_transaction',
  'delete_transaction',
  'toggle_payment_status',
  'move_transaction_day',
  'update_payroll_and_rate_steps',
  'adjust_account_balance',
  'transfer_between_accounts',
  'manage_savings_goal'
]);

const AI_CAPABILITIES = [
  { id: 'overview', label: 'Lectura de cuentas, tarjetas y calendario', readOnly: true },
  { id: 'forecast', label: 'Estimación de próximos gastos y liquidez', readOnly: true },
  { id: 'expenses', label: 'Crear, editar, mover o borrar gastos e ingresos', readOnly: false },
  { id: 'payrolls', label: 'Editar nóminas, tramos salariales y pagas extra', readOnly: false },
  { id: 'accounts', label: 'Ajustar saldos bancarios y registrar traspasos', readOnly: false },
  { id: 'loans_goals', label: 'Simular amortización de hipoteca y gestionar metas', readOnly: false }
];

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function shiftMonthKey(monthKey, offset) {
  const [yStr, mStr] = String(monthKey || getLocalMonthKey()).split('-');
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || (new Date().getMonth() + 1);
  const d = new Date(y, m - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getAiConfigStatus() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  return {
    configured: Boolean(apiKey),
    model,
    projectName: 'Hogar OS',
    toolsCount: TOOL_DECLARATIONS.length,
    capabilities: AI_CAPABILITIES
  };
}

/**
 * Declaraciones de Function Calling compatibles con Gemini 3.5 Flash Lite.
 */
const TOOL_DECLARATIONS = [
  {
    name: 'get_financial_overview',
    description: 'Obtiene el resumen financiero completo de un mes (YYYY-MM): ingresos, gastos, saldo neto previsto, cuentas bancarias con tarjetas, desglose por categorías/grupos, próximos 7 días y listado de movimientos.',
    parameters: {
      type: 'OBJECT',
      properties: {
        month: { type: 'STRING', description: 'Mes en formato YYYY-MM. Si se omite, usa el mes actual.' }
      }
    }
  },
  {
    name: 'get_year_summary',
    description: 'Obtiene la proyección y totales consolidados de los 12 meses de un año concreto.',
    parameters: {
      type: 'OBJECT',
      properties: {
        year: { type: 'INTEGER', description: 'Año (por ejemplo 2026). Por defecto el año actual.' }
      }
    }
  },
  {
    name: 'list_transactions',
    description: 'Lista las reglas maestras de transacciones (gastos e ingresos fijos y puntuales) con su ID real para poder consultarlas, editarlas o borrarlas.',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', description: 'Filtrar por "gasto" o "ingreso".' },
        frequency: { type: 'STRING', description: 'Filtrar por frecuencia: mensual, trimestral, semestral, anual o puntual.' },
        search: { type: 'STRING', description: 'Texto a buscar en título, categoría, notas o tarjeta.' },
        accountId: { type: 'STRING', description: 'ID de cuenta bancaria para filtrar.' },
        activeOnly: { type: 'BOOLEAN', description: 'Si true, devuelve solo transacciones activas.' }
      }
    }
  },
  {
    name: 'list_payrolls',
    description: 'Lista todas las nóminas e ingresos recurrentes con su importe base, importe efectivo del mes actual, tramos salariales (rateSteps), pagas extra (extraPays) y cuenta bancaria.',
    parameters: {
      type: 'OBJECT',
      properties: {
        month: { type: 'STRING', description: 'Mes YYYY-MM de referencia para evaluar el tramo activo.' }
      }
    }
  },
  {
    name: 'list_accounts_and_loans',
    description: 'Devuelve todas las cuentas bancarias con saldos y tarjetas, los últimos 15 traspasos entre cuentas, los préstamos/hipoteca, las metas de ahorro y las categorías disponibles.',
    parameters: {
      type: 'OBJECT',
      properties: {}
    }
  },
  {
    name: 'forecast_upcoming_expenses',
    description: 'Calcula una estimación realista de los próximos meses combinando ingresos/gastos programados en calendario (hipoteca, recibos anuales/semestrales, pagas extra) con la media histórica de gasto puntual variable de los últimos 3 meses.',
    parameters: {
      type: 'OBJECT',
      properties: {
        monthsAhead: { type: 'INTEGER', description: 'Número de meses a proyectar (entre 1 y 12, por defecto 3).' }
      }
    }
  },
  {
    name: 'simulate_loan_amortization',
    description: 'Simula una amortización anticipada sobre la hipoteca u otro préstamo en modalidad reducir plazo o reducir cuota mensual.',
    parameters: {
      type: 'OBJECT',
      properties: {
        loanId: { type: 'STRING', description: 'ID del préstamo obtenido de list_accounts_and_loans.' },
        extraAmount: { type: 'NUMBER', description: 'Importe extraordinario a amortizar en euros.' },
        mode: { type: 'STRING', description: '"reduce_term" (acortar años/meses) o "reduce_payment" (bajar cuota mensual).' }
      },
      required: ['loanId', 'extraAmount']
    }
  },
  {
    name: 'add_expense_or_income',
    description: 'Añade un nuevo gasto o ingreso (puntual o recurrente). Si es un gasto puntual, lo sincroniza también con la tabla gastos_puntuales de Neon PostgreSQL.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Concepto o comercio del gasto o ingreso.' },
        amount: { type: 'NUMBER', description: 'Importe en euros (positivo).' },
        type: { type: 'STRING', description: '"gasto" o "ingreso".' },
        category: { type: 'STRING', description: 'Categoría (ej: Alimentación, Restaurantes & Bares, Vivienda, Transporte, Sueldo, etc.).' },
        frequency: { type: 'STRING', description: '"puntual", "mensual", "trimestral", "semestral" o "anual".' },
        date: { type: 'STRING', description: 'Fecha YYYY-MM-DD para movimientos puntuales.' },
        dayOfMonth: { type: 'INTEGER', description: 'Día del mes (1-31) para recurrentes.' },
        monthOfYear: { type: 'INTEGER', description: 'Mes del año (1-12) para anuales/semestrales/trimestrales.' },
        accountId: { type: 'STRING', description: 'ID de cuenta bancaria (ej: acc-sabadell, acc-santander, acc-santander-prepago, acc-upone, acc-bankinter-irene).' },
        cardId: { type: 'STRING', description: 'ID de tarjeta asociada si aplica.' },
        cardName: { type: 'STRING', description: 'Nombre de la tarjeta pagadora si aplica.' },
        paymentMethod: { type: 'STRING', description: 'Método de pago (Apple Pay, Domiciliado, Transferencia, etc.).' },
        initialPaid: { type: 'BOOLEAN', description: 'Si ya está pagado/cobrado este mes.' },
        notes: { type: 'STRING', description: 'Notas adicionales.' },
        startDate: { type: 'STRING', description: 'Fecha de inicio YYYY-MM o YYYY-MM-DD.' },
        endDate: { type: 'STRING', description: 'Fecha de fin opcional YYYY-MM o YYYY-MM-DD.' },
        activeMonths: {
          type: 'ARRAY',
          items: { type: 'INTEGER' },
          description: 'Lista opcional de meses activos (1-12) si no aplica todos los meses.'
        }
      },
      required: ['title', 'amount', 'type']
    }
  },
  {
    name: 'update_transaction',
    description: 'Edita una transacción existente por su ID, ya sea en su regla general ("rule") o como excepción para un solo mes ("month_only").',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'ID exacto de la transacción.' },
        scope: { type: 'STRING', description: '"rule" (todos los meses futuros, por defecto) o "month_only" (solo un mes).' },
        month: { type: 'STRING', description: 'Mes YYYY-MM obligatorio cuando scope es "month_only".' },
        title: { type: 'STRING' },
        amount: { type: 'NUMBER' },
        category: { type: 'STRING' },
        frequency: { type: 'STRING' },
        dayOfMonth: { type: 'INTEGER' },
        monthOfYear: { type: 'INTEGER' },
        accountId: { type: 'STRING' },
        cardId: { type: 'STRING' },
        cardName: { type: 'STRING' },
        paymentMethod: { type: 'STRING' },
        startDate: { type: 'STRING' },
        endDate: { type: 'STRING' },
        active: { type: 'BOOLEAN' },
        activeMonths: { type: 'ARRAY', items: { type: 'INTEGER' } },
        notes: { type: 'STRING' }
      },
      required: ['id']
    }
  },
  {
    name: 'delete_transaction',
    description: 'Elimina una transacción completa ("rule") o la excluye solo en un mes concreto ("month_only").',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'ID exacto de la transacción.' },
        scope: { type: 'STRING', description: '"rule" o "month_only". Por defecto "rule".' },
        month: { type: 'STRING', description: 'Mes YYYY-MM obligatorio si scope es "month_only".' }
      },
      required: ['id']
    }
  },
  {
    name: 'toggle_payment_status',
    description: 'Marca o desmarca como pagado/cobrado un movimiento en un mes concreto (ajusta además el saldo real de la cuenta asociada).',
    parameters: {
      type: 'OBJECT',
      properties: {
        month: { type: 'STRING', description: 'Mes YYYY-MM.' },
        transactionId: { type: 'STRING', description: 'ID de la transacción o paga extra (ej: id_extra_0).' },
        paid: { type: 'BOOLEAN', description: 'true para pagado/cobrado, false para pendiente.' }
      },
      required: ['month', 'transactionId', 'paid']
    }
  },
  {
    name: 'move_transaction_day',
    description: 'Mueve una transacción o paga extra a otro día del mes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'ID de la transacción o paga extra.' },
        targetDay: { type: 'INTEGER', description: 'Nuevo día del mes (1-31).' },
        month: { type: 'STRING', description: 'Mes YYYY-MM opcional para excepción mensual.' }
      },
      required: ['id', 'targetDay']
    }
  },
  {
    name: 'update_payroll_and_rate_steps',
    description: 'Gestiona nóminas: genera o edita tramos salariales (rateSteps), cambia el sueldo base o añade/edita/borra pagas extra.',
    parameters: {
      type: 'OBJECT',
      properties: {
        transactionId: { type: 'STRING', description: 'ID de la nómina (obtenido con list_payrolls).' },
        action: {
          type: 'STRING',
          description: 'Acción: "add_rate_step", "update_rate_step", "delete_rate_step", "update_base", "upsert_extra_pay" o "delete_extra_pay".'
        },
        startDate: { type: 'STRING', description: 'Inicio de vigencia del tramo (YYYY-MM).' },
        endDate: { type: 'STRING', description: 'Fin opcional del tramo (YYYY-MM) o vacío para indefinido.' },
        amount: { type: 'NUMBER', description: 'Importe neto mensual para tramo o nómina base.' },
        notes: { type: 'STRING', description: 'Concepto o motivo de la revisión salarial o extra.' },
        stepId: { type: 'STRING', description: 'ID del tramo salarial a modificar o eliminar.' },
        closePreviousStep: { type: 'BOOLEAN', description: 'Si true (por defecto), cierra automáticamente el tramo previo abierto en el mes anterior.' },
        title: { type: 'STRING', description: 'Título de la nómina base.' },
        dayOfMonth: { type: 'INTEGER', description: 'Día de cobro (1-31).' },
        accountId: { type: 'STRING', description: 'Cuenta de ingreso.' },
        extraPayId: { type: 'STRING', description: 'ID de la paga extra si se edita/borra.' },
        extraTitle: { type: 'STRING', description: 'Título de la paga extra (ej: Paga Extra Verano).' },
        extraMonth: { type: 'INTEGER', description: 'Mes de cobro de la paga extra (1-12).' },
        extraDayOfMonth: { type: 'INTEGER', description: 'Día del mes de la paga extra.' },
        extraAmount: { type: 'NUMBER', description: 'Importe neto de la paga extra.' }
      },
      required: ['transactionId', 'action']
    }
  },
  {
    name: 'adjust_account_balance',
    description: 'Ajusta el saldo real de una cuenta bancaria ya sea fijando un saldo exacto (exactBalance) o aplicando una diferencia (delta).',
    parameters: {
      type: 'OBJECT',
      properties: {
        accountId: { type: 'STRING', description: 'ID de la cuenta bancaria.' },
        exactBalance: { type: 'NUMBER', description: 'Nuevo saldo exacto en euros.' },
        delta: { type: 'NUMBER', description: 'Variación positiva o negativa respecto al saldo actual.' },
        reason: { type: 'STRING', description: 'Motivo del ajuste.' }
      },
      required: ['accountId']
    }
  },
  {
    name: 'transfer_between_accounts',
    description: 'Registra una transferencia o recarga entre dos cuentas propias (por ejemplo, recargar Prepago Joven Santander desde Cuenta Online Santander).',
    parameters: {
      type: 'OBJECT',
      properties: {
        fromAccountId: { type: 'STRING', description: 'ID de la cuenta de origen.' },
        toAccountId: { type: 'STRING', description: 'ID de la cuenta de destino.' },
        amount: { type: 'NUMBER', description: 'Importe a traspasar en euros (> 0).' },
        date: { type: 'STRING', description: 'Fecha YYYY-MM-DD.' },
        notes: { type: 'STRING', description: 'Concepto del traspaso.' }
      },
      required: ['fromAccountId', 'toAccountId', 'amount']
    }
  },
  {
    name: 'manage_savings_goal',
    description: 'Crea, actualiza, aporta saldo o elimina metas de ahorro familiares.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: '"create", "update", "contribute" o "delete".' },
        goalId: { type: 'STRING', description: 'ID de la meta para update/contribute/delete.' },
        name: { type: 'STRING', description: 'Nombre o título de la meta.' },
        targetAmount: { type: 'NUMBER', description: 'Importe objetivo en euros.' },
        currentAmount: { type: 'NUMBER', description: 'Saldo actual acumulado.' },
        targetDate: { type: 'STRING', description: 'Fecha límite YYYY-MM.' },
        contributeAmount: { type: 'NUMBER', description: 'Importe a aportar en action="contribute".' }
      },
      required: ['action']
    }
  }
];

function summarizeForecast(monthsAhead = 3) {
  const safeAhead = Math.min(12, Math.max(1, parseInt(monthsAhead, 10) || 3));
  const currentMonth = getLocalMonthKey();
  const transactions = db.getFinanceTransactions();

  // 1. Media histórica de gastos puntuales (últimos 3 meses con datos o calendario)
  const historyMonths = [-2, -1, 0].map((offset) => shiftMonthKey(currentMonth, offset));
  const variableByCategory = {};
  const variableByAccount = {};
  let totalHistVariable = 0;

  historyMonths.forEach((mk) => {
    const mData = db.calculateMonthFinance(mk);
    const punctualExpenses = (mData.items || []).filter(
      (i) => i.type === 'gasto' && !i.isRecurring && i.frequency === 'puntual'
    );
    punctualExpenses.forEach((item) => {
      const amt = Number(item.amount) || 0;
      totalHistVariable += amt;
      variableByCategory[item.category] = round2((variableByCategory[item.category] || 0) + amt);
      const accName = item.bankName || item.accountId || 'General';
      variableByAccount[accName] = round2((variableByAccount[accName] || 0) + amt);
    });
  });

  // También contar meses históricos que realmente tienen movimientos puntuales (mínimo 1)
  const activeHistMonthsCount = Math.max(
    1,
    historyMonths.filter((mk) =>
      transactions.some((t) => t.type === 'gasto' && t.frequency === 'puntual' && (t.startDate || '').startsWith(mk))
    ).length
  );

  const estimatedMonthlyVariable = round2(totalHistVariable / activeHistMonthsCount);
  const topVariableCategories = Object.entries(variableByCategory)
    .map(([category, total]) => ({ category, monthlyAvg: round2(total / activeHistMonthsCount), sampleTotal: round2(total) }))
    .sort((a, b) => b.monthlyAvg - a.monthlyAvg)
    .slice(0, 6);

  // 2. Proyección de próximos N meses
  const accounts = db.getBankAccounts();
  let runningTotalCash = round2(accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0));
  const projectedMonths = [];

  for (let i = 0; i < safeAhead; i++) {
    const mk = shiftMonthKey(currentMonth, i);
    const summary = db.calculateMonthFinance(mk);
    const scheduledItems = summary.items || [];

    const recurringExpenses = round2(
      scheduledItems.filter((it) => it.type === 'gasto' && it.isRecurring).reduce((s, it) => s + (Number(it.amount) || 0), 0)
    );
    const alreadyRecordedPunctual = round2(
      scheduledItems.filter((it) => it.type === 'gasto' && !it.isRecurring).reduce((s, it) => s + (Number(it.amount) || 0), 0)
    );
    const remainingVariableEstimate = i === 0
      ? round2(Math.max(0, estimatedMonthlyVariable - alreadyRecordedPunctual))
      : estimatedMonthlyVariable;

    const totalProjectedExpenses = round2((summary.totalExpenses || 0) + remainingVariableEstimate);
    const projectedNetWithVariable = round2((summary.totalIncome || 0) - totalProjectedExpenses);

    // Calcular impacto pendiente desde el saldo vivo actual
    const pendingIncome = round2(
      scheduledItems.filter((it) => it.type === 'ingreso' && !it.paid).reduce((s, it) => s + (Number(it.amount) || 0), 0)
    );
    const pendingScheduledExpenses = round2(
      scheduledItems.filter((it) => it.type === 'gasto' && !it.paid).reduce((s, it) => s + (Number(it.amount) || 0), 0)
    );
    if (i === 0) {
      runningTotalCash = round2(runningTotalCash + pendingIncome - pendingScheduledExpenses - remainingVariableEstimate);
    } else {
      runningTotalCash = round2(runningTotalCash + projectedNetWithVariable);
    }

    const notableBills = scheduledItems
      .filter((it) => it.type === 'gasto' && (it.frequency !== 'mensual' || it.amount >= 250))
      .map((it) => ({ title: it.title, day: it.dayOfMonth, amount: it.amount, category: it.category, frequency: it.frequency, paid: it.paid }));

    const extraPays = scheduledItems
      .filter((it) => it.type === 'ingreso' && it.isExtraPay)
      .map((it) => ({ title: it.title, day: it.dayOfMonth, amount: it.amount }));

    projectedMonths.push({
      month: mk,
      scheduledIncome: summary.totalIncome,
      recurringExpenses,
      alreadyRecordedPunctualExpenses: alreadyRecordedPunctual,
      additionalVariableEstimate: remainingVariableEstimate,
      combinedProjectedExpenses: totalProjectedExpenses,
      projectedNetBalance: projectedNetWithVariable,
      estimatedEndOfMonthTotalLiquidity: runningTotalCash,
      notableBills,
      extraPays
    });
  }

  return {
    baseMonth: currentMonth,
    historyWindowMonths: historyMonths,
    activeHistorySampleMonths: activeHistMonthsCount,
    estimatedMonthlyVariable,
    topVariableCategories,
    variableByAccountMonthlyAvg: Object.fromEntries(
      Object.entries(variableByAccount).map(([k, v]) => [k, round2(v / activeHistMonthsCount)])
    ),
    projectedMonths
  };
}

async function executeToolCall(name, args = {}) {
  switch (name) {
    case 'get_financial_overview': {
      const month = args.month || getLocalMonthKey();
      const s = db.calculateMonthFinance(month);
      return {
        month: s.month,
        totalIncome: s.totalIncome,
        totalExpenses: s.totalExpenses,
        projectedBalance: s.projectedBalance,
        paidIncome: s.paidIncome,
        paidExpenses: s.paidExpenses,
        pendingExpensesCount: s.pendingExpensesCount,
        pendingExpensesTotal: s.pendingExpensesTotal,
        totalCashBalance: s.totalCashBalance,
        totalProjectedCash: s.totalProjectedCash,
        accountsSummary: (s.accountsSummary || []).map((a) => ({
          id: a.id,
          name: a.name,
          owner: a.owner,
          type: a.type,
          balance: a.balance,
          projectedBalance: a.projectedBalance,
          monthIncome: a.monthIncome,
          monthExpenses: a.monthExpenses,
          monthPendingExpenses: a.monthPendingExpenses,
          cardBreakdown: a.cardBreakdown
        })),
        categoryList: s.categoryList,
        groupList: s.groupList,
        upcoming7Days: (s.upcoming7Days || []).map((i) => ({
          id: i.id,
          title: i.title,
          amount: i.amount,
          dayOfMonth: i.dayOfMonth,
          category: i.category,
          bankName: i.bankName
        })),
        itemsCount: (s.items || []).length,
        items: (s.items || []).slice(0, 80).map((i) => ({
          id: i.id,
          title: i.title,
          amount: i.amount,
          type: i.type,
          category: i.category,
          categoryGroup: i.categoryGroup,
          frequency: i.frequency,
          dayOfMonth: i.dayOfMonth,
          paid: i.paid,
          accountId: i.accountId,
          bankName: i.bankName,
          cardId: i.cardId,
          cardName: i.cardName,
          isExtraPay: Boolean(i.isExtraPay),
          isOverridden: Boolean(i.isOverridden)
        }))
      };
    }

    case 'get_year_summary': {
      const year = parseInt(args.year, 10) || new Date().getFullYear();
      let annualIncome = 0;
      let annualExpenses = 0;
      const months = [];
      for (let m = 1; m <= 12; m++) {
        const mk = `${year}-${String(m).padStart(2, '0')}`;
        const s = db.calculateMonthFinance(mk);
        annualIncome += s.totalIncome || 0;
        annualExpenses += s.totalExpenses || 0;
        months.push({
          month: mk,
          totalIncome: s.totalIncome,
          totalExpenses: s.totalExpenses,
          projectedBalance: s.projectedBalance,
          pendingExpensesCount: s.pendingExpensesCount,
          highlights: (s.items || [])
            .filter((it) => it.frequency !== 'mensual' && (it.amount >= 150 || it.isExtraPay))
            .map((it) => ({ title: it.title, type: it.type, amount: it.amount, day: it.dayOfMonth }))
        });
      }
      return {
        year,
        annualIncome: round2(annualIncome),
        annualExpenses: round2(annualExpenses),
        annualNetSavings: round2(annualIncome - annualExpenses),
        months
      };
    }

    case 'list_transactions': {
      let list = db.getFinanceTransactions();
      if (args.type) list = list.filter((t) => t.type === args.type);
      if (args.frequency) list = list.filter((t) => t.frequency === args.frequency);
      if (args.accountId) list = list.filter((t) => t.accountId === args.accountId);
      if (args.activeOnly) list = list.filter((t) => t.active !== false);
      if (args.search) {
        const q = String(args.search).toLowerCase();
        list = list.filter((t) =>
          [t.title, t.category, t.notes, t.cardName, t.bank, t.paymentMethod]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        );
      }
      return list.slice(0, 100).map((t) => ({
        id: t.id,
        title: t.title,
        amount: t.amount,
        type: t.type,
        category: t.category,
        frequency: t.frequency,
        dayOfMonth: t.dayOfMonth,
        monthOfYear: t.monthOfYear,
        startDate: t.startDate,
        endDate: t.endDate,
        active: t.active !== false,
        accountId: t.accountId,
        bank: t.bank,
        cardId: t.cardId,
        cardName: t.cardName,
        activeMonths: t.activeMonths,
        rateSteps: t.rateSteps || [],
        extraPays: t.extraPays || [],
        notes: t.notes
      }));
    }

    case 'list_payrolls': {
      const refMonth = args.month || getLocalMonthKey();
      const payrolls = db.getFinanceTransactions().filter((t) => t.type === 'ingreso' && t.frequency !== 'puntual');
      return payrolls.map((t) => {
        const step = db._getEffectiveRateStep(t, refMonth);
        return {
          id: t.id,
          title: t.title,
          baseAmount: t.amount,
          effectiveAmountForMonth: step?.amount !== undefined ? parseEuroAmount(step.amount, t.amount) : t.amount,
          activeRateStep: step,
          dayOfMonth: t.dayOfMonth,
          accountId: t.accountId,
          bank: t.bank,
          startDate: t.startDate,
          rateSteps: t.rateSteps || [],
          extraPays: t.extraPays || [],
          notes: t.notes
        };
      });
    }

    case 'list_accounts_and_loans': {
      return {
        accounts: db.getBankAccounts(),
        recentTransfers: db.getAccountTransfers(15),
        loans: db.getLoans(),
        goals: db.getGoals(),
        categories: db.getFinanceCategories().map((c) => ({ name: c.name, group: c.group }))
      };
    }

    case 'forecast_upcoming_expenses': {
      return summarizeForecast(args.monthsAhead || 3);
    }

    case 'simulate_loan_amortization': {
      return db.simulateLoanAmortization(args.loanId, args.extraAmount, args.mode || 'reduce_term');
    }

    case 'add_expense_or_income': {
      const type = args.type === 'ingreso' ? 'ingreso' : 'gasto';
      const frequency = args.frequency || (args.date ? 'puntual' : 'mensual');
      if (type === 'gasto' && frequency === 'puntual') {
        const result = await db.addPunctualExpenseShortcut({
          titulo: args.title,
          importe: args.amount,
          categoria: args.category || 'Gastos Puntuales',
          fecha: args.date || (args.startDate && args.startDate.length >= 10 ? args.startDate : getLocalISODate()),
          accountId: args.accountId,
          cardId: args.cardId,
          cardName: args.cardName,
          metodo_pago: args.paymentMethod || args.cardName || 'Apple Pay',
          notas: args.notes || 'Registrado por Asistente IA',
          origen: 'asistente_ia',
          pagado: args.initialPaid !== undefined ? Boolean(args.initialPaid) : true
        });
        return {
          mode: 'punctual_shortcut',
          id: result.id,
          title: result.titulo,
          amount: result.importe,
          accountId: result.accountId,
          cardName: result.cardName,
          date: result.fecha,
          paid: result.pagado,
          message: result.message
        };
      }

      const created = db.addFinanceTransaction({
        title: args.title,
        amount: args.amount,
        type,
        category: args.category || (type === 'ingreso' ? 'Sueldo' : 'General'),
        frequency,
        dayOfMonth: args.dayOfMonth,
        monthOfYear: args.monthOfYear,
        startDate: args.startDate || args.date || getLocalISODate(),
        endDate: args.endDate || null,
        accountId: args.accountId,
        cardId: args.cardId,
        cardName: args.cardName,
        paymentMethod: args.paymentMethod,
        initialPaid: Boolean(args.initialPaid),
        activeMonths: args.activeMonths,
        notes: args.notes || 'Creado por Asistente IA'
      });
      return { mode: 'transaction', created };
    }

    case 'update_transaction': {
      if (args.scope === 'month_only') {
        if (!args.month) throw new Error('Se requiere month (YYYY-MM) para editar solo un mes');
        const override = db.createMonthOverride(args.id, args.month, {
          title: args.title,
          amount: args.amount,
          category: args.category,
          dayOfMonth: args.dayOfMonth,
          notes: args.notes
        });
        return { scope: 'month_only', override };
      }

      const updates = {};
      const fields = [
        'title', 'amount', 'category', 'frequency', 'dayOfMonth', 'monthOfYear',
        'accountId', 'cardId', 'cardName', 'paymentMethod', 'startDate', 'endDate',
        'active', 'activeMonths', 'notes'
      ];
      fields.forEach((f) => {
        if (args[f] !== undefined) updates[f] = args[f];
      });
      const updated = db.updateFinanceTransaction(args.id, updates, 'future');
      if (!updated) throw new Error(`Transacción ${args.id} no encontrada`);
      return { scope: 'rule', updated };
    }

    case 'delete_transaction': {
      if (args.scope === 'month_only') {
        if (!args.month) throw new Error('Se requiere month (YYYY-MM) para excluir solo un mes');
        return db.excludeTransactionFromMonth(args.id, args.month);
      }
      return db.deleteFinanceTransaction(args.id);
    }

    case 'toggle_payment_status': {
      const payment = db.togglePaymentStatus(args.month, args.transactionId, Boolean(args.paid));
      return { month: args.month, transactionId: args.transactionId, payment };
    }

    case 'move_transaction_day': {
      const res = db.moveTransactionDay(args.id, args.targetDay, args.month || getLocalMonthKey());
      if (!res?.success) throw new Error(res?.error || 'No se pudo mover la transacción');
      return res;
    }

    case 'update_payroll_and_rate_steps': {
      const tx = db.getFinanceTransactions().find((t) => t.id === args.transactionId);
      if (!tx) throw new Error(`Nómina ${args.transactionId} no encontrada`);

      const action = args.action;
      if (action === 'add_rate_step') {
        if (!args.startDate || args.amount === undefined) {
          throw new Error('Se requieren startDate (YYYY-MM) y amount para añadir un tramo salarial');
        }
        const startNorm = String(args.startDate).slice(0, 7);
        const currentSteps = Array.isArray(tx.rateSteps) ? JSON.parse(JSON.stringify(tx.rateSteps)) : [];
        const closePrev = args.closePreviousStep !== false;
        if (closePrev) {
          const prevMonth = shiftMonthKey(startNorm, -1);
          currentSteps.forEach((s) => {
            const sStart = (s.startDate || '').slice(0, 7);
            if (!s.endDate && sStart && sStart < startNorm) {
              s.endDate = prevMonth;
            }
          });
        }
        const newStep = {
          id: `step-${Date.now()}`,
          startDate: startNorm,
          endDate: args.endDate ? String(args.endDate).slice(0, 7) : null,
          amount: parseEuroAmount(args.amount, tx.amount),
          frequency: 'mensual',
          notes: args.notes || 'Tramo salarial generado por Asistente IA'
        };
        currentSteps.push(newStep);
        currentSteps.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
        db.updateFinanceTransaction(tx.id, { rateSteps: currentSteps });
        return { action, transactionId: tx.id, payroll: tx.title, newStep, rateSteps: currentSteps };
      }

      if (action === 'update_rate_step') {
        const currentSteps = Array.isArray(tx.rateSteps) ? JSON.parse(JSON.stringify(tx.rateSteps)) : [];
        const target = currentSteps.find(
          (s) => (args.stepId && s.id === args.stepId) || (args.startDate && (s.startDate || '').startsWith(String(args.startDate).slice(0, 7)))
        );
        if (!target) throw new Error('Tramo salarial no encontrado');
        if (args.startDate !== undefined) target.startDate = String(args.startDate).slice(0, 7);
        if (args.endDate !== undefined) target.endDate = args.endDate ? String(args.endDate).slice(0, 7) : null;
        if (args.amount !== undefined) target.amount = parseEuroAmount(args.amount, target.amount);
        if (args.notes !== undefined) target.notes = args.notes;
        db.updateFinanceTransaction(tx.id, { rateSteps: currentSteps });
        return { action, transactionId: tx.id, updatedStep: target, rateSteps: currentSteps };
      }

      if (action === 'delete_rate_step') {
        const currentSteps = (tx.rateSteps || []).filter((s) => s.id !== args.stepId);
        db.updateFinanceTransaction(tx.id, { rateSteps: currentSteps });
        return { action, transactionId: tx.id, remainingRateSteps: currentSteps };
      }

      if (action === 'update_base') {
        const updates = {};
        if (args.amount !== undefined) updates.amount = args.amount;
        if (args.title !== undefined) updates.title = args.title;
        if (args.dayOfMonth !== undefined) updates.dayOfMonth = args.dayOfMonth;
        if (args.accountId !== undefined) updates.accountId = args.accountId;
        if (args.notes !== undefined) updates.notes = args.notes;
        const res = db.updateFinanceTransaction(tx.id, updates);
        return { action, transactionId: tx.id, transaction: res?.transaction };
      }

      if (action === 'upsert_extra_pay') {
        if (!args.extraMonth) throw new Error('Se requiere extraMonth (1-12) para añadir o editar paga extra');
        const extras = Array.isArray(tx.extraPays) ? JSON.parse(JSON.stringify(tx.extraPays)) : [];
        const existing = extras.find(
          (e) => (args.extraPayId && e.id === args.extraPayId) || (!args.extraPayId && Number(e.month) === Number(args.extraMonth))
        );
        if (existing) {
          if (args.extraTitle !== undefined) existing.title = args.extraTitle;
          if (args.extraMonth !== undefined) existing.month = Number(args.extraMonth);
          if (args.extraDayOfMonth !== undefined) existing.dayOfMonth = Number(args.extraDayOfMonth);
          if (args.extraAmount !== undefined) existing.amount = parseEuroAmount(args.extraAmount, existing.amount);
          if (args.notes !== undefined) existing.notes = args.notes;
        } else {
          extras.push({
            id: args.extraPayId || `extra-${Date.now()}`,
            title: args.extraTitle || 'Paga Extra',
            month: Number(args.extraMonth),
            dayOfMonth: Number(args.extraDayOfMonth) || Number(tx.dayOfMonth) || 25,
            amount: args.extraAmount !== undefined ? parseEuroAmount(args.extraAmount, tx.amount) : parseEuroAmount(tx.amount, 0),
            notes: args.notes || ''
          });
        }
        db.updateFinanceTransaction(tx.id, { extraPays: extras });
        return { action, transactionId: tx.id, extraPays: extras };
      }

      if (action === 'delete_extra_pay') {
        const extras = (tx.extraPays || []).filter((e) => {
          if (args.extraPayId) return e.id !== args.extraPayId;
          if (args.extraMonth) return Number(e.month) !== Number(args.extraMonth);
          return true;
        });
        db.updateFinanceTransaction(tx.id, { extraPays: extras });
        return { action, transactionId: tx.id, extraPays: extras };
      }

      throw new Error(`Acción de nómina no reconocida: ${action}`);
    }

    case 'adjust_account_balance': {
      const updated = db.adjustBankAccountBalance(args.accountId, {
        balance: args.exactBalance,
        delta: args.delta,
        reason: args.reason || 'Ajuste realizado por Asistente IA'
      });
      return { accountId: updated.id, name: updated.name, newBalance: updated.balance };
    }

    case 'transfer_between_accounts': {
      return db.transferBetweenAccounts({
        fromAccountId: args.fromAccountId,
        toAccountId: args.toAccountId,
        amount: args.amount,
        date: args.date,
        concept: args.notes || 'Traspaso ordenado al Asistente IA'
      });
    }

    case 'manage_savings_goal': {
      const action = args.action;
      if (action === 'create') {
        return db.addGoal({
          title: args.name || 'Meta de ahorro',
          targetAmount: args.targetAmount || 1000,
          currentAmount: args.currentAmount || 0,
          deadline: args.targetDate || null
        });
      }
      if (action === 'update') {
        const updates = {};
        if (args.name !== undefined) updates.title = args.name;
        if (args.targetAmount !== undefined) updates.targetAmount = args.targetAmount;
        if (args.currentAmount !== undefined) updates.currentAmount = args.currentAmount;
        if (args.targetDate !== undefined) updates.deadline = args.targetDate;
        return db.updateGoal(args.goalId, updates);
      }
      if (action === 'contribute') {
        return db.contributeGoal(args.goalId, args.contributeAmount || 0);
      }
      if (action === 'delete') {
        return db.deleteGoal(args.goalId);
      }
      throw new Error(`Acción de meta no soportada: ${action}`);
    }

    default:
      throw new Error(`Tool desconocida: ${name}`);
  }
}

function summarizeActionResult(name, args, result) {
  switch (name) {
    case 'get_financial_overview':
      return `Consultado mes ${result.month} (${result.itemsCount} movimientos)`;
    case 'get_year_summary':
      return `Consultado resumen anual ${result.year}`;
    case 'list_transactions':
      return `Listadas ${Array.isArray(result) ? result.length : 0} reglas de movimientos`;
    case 'list_payrolls':
      return `Consultadas ${Array.isArray(result) ? result.length : 0} nóminas y tramos`;
    case 'list_accounts_and_loans':
      return `Consultadas ${result.accounts?.length || 0} cuentas y ${result.loans?.length || 0} préstamos`;
    case 'forecast_upcoming_expenses':
      return `Estimación generada para ${result.projectedMonths?.length || 0} meses`;
    case 'simulate_loan_amortization':
      return `Simulada amortización de ${args.extraAmount} €`;
    case 'add_expense_or_income':
      return `Añadido ${args.type || 'gasto'}: «${args.title}» (${args.amount} €)`;
    case 'update_transaction':
      return `Actualizada transacción ${args.id} (${args.scope || 'rule'})`;
    case 'delete_transaction':
      return `Eliminada transacción ${args.id} (${args.scope || 'rule'})`;
    case 'toggle_payment_status':
      return `${args.paid ? 'Marcado pagado/cobrado' : 'Marcado pendiente'} (${args.month})`;
    case 'move_transaction_day':
      return `Movido al día ${args.targetDay}`;
    case 'update_payroll_and_rate_steps':
      return `Nómina actualizada (${args.action})`;
    case 'adjust_account_balance':
      return `Saldo ajustado en ${result.name}: ${result.newBalance} €`;
    case 'transfer_between_accounts':
      return `Traspaso de ${result.amount} € de ${result.from?.name} a ${result.to?.name}`;
    case 'manage_savings_goal':
      return `Meta de ahorro (${args.action}) actualizada`;
    default:
      return name;
  }
}

function buildSystemInstruction(currentMonth) {
  const today = getLocalISODate();
  const activeMonth = currentMonth || getLocalMonthKey();
  return `Eres el Asistente Financiero y de Hogar IA integrado dentro de **Hogar OS** (sistema doméstico y económico de Sergio e Irene en España, moneda EUR €).

Contexto temporal real:
- Fecha actual del sistema: ${today}
- Mes visible en la app de Economía: ${activeMonth}

Reglas estrictas de funcionamiento:
1. NUNCA inventes saldos, movimientos, fechas ni importes. Antes de responder o actuar, usa siempre las herramientas de lectura (get_financial_overview, list_transactions, list_payrolls, list_accounts_and_loans, forecast_upcoming_expenses).
2. Antes de modificar o borrar cualquier transacción, nómina o tramo, obtén primero su ID real consultando con las tools de lectura.
3. Cuando el usuario adjunte una foto de un ticket, factura o PDF de nómina, extrae comercio/concepto, importe exacto, fecha, categoría y tarjeta/cuenta probable; si pide registrarlo, usa add_expense_or_income o update_payroll_and_rate_steps; si solo pregunta, preséntale el resumen y pregúntale si lo guardas.
4. Para estimaciones de próximos gastos, invoca SIEMPRE forecast_upcoming_expenses para cruzar gastos fijos/anuales programados (como hipoteca, recibos, pagas extra) con la media real de gasto puntual variable.
5. Para cambios salariales o nuevos tramos de nómina, usa update_payroll_and_rate_steps con action="add_rate_step", respetando fechas YYYY-MM, cerrando el tramo previo abierto si corresponde (closePreviousStep=true) y explicando claramente desde qué mes aplica y el impacto anual.
6. Responde siempre en español natural, claro, directo y estructurado (listas breves, negritas en cifras clave e importes formateados en euros). Si realizas cambios en base de datos, confirma exactamente qué se ha modificado y en qué cuenta/mes.`;
}

function buildGeminiContents(messages = []) {
  return (messages || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'model'))
    .slice(-20)
    .map((m) => {
      const parts = [];
      if (m.text && String(m.text).trim()) {
        parts.push({ text: String(m.text) });
      }
      if (Array.isArray(m.attachments)) {
        m.attachments.forEach((att) => {
          if (att?.data && att?.mimeType) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType,
                data: att.data
              }
            });
          }
        });
      }
      if (parts.length === 0) {
        parts.push({ text: ' ' });
      }
      return {
        role: m.role === 'model' ? 'model' : 'user',
        parts
      };
    });
}

/**
 * Ejecuta una conversación completa con Gemini 3.5 Flash Lite y Function Calling sobre Hogar OS.
 */
export async function runFinanceAssistant({ messages = [], currentMonth = null, actorUser = 'Sistema', ip = null } = {}) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor (.env).');
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('Se requiere al menos un mensaje para iniciar la consulta.');
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const contents = buildGeminiContents(messages);
  const actionsPerformed = [];
  let dataMutated = false;
  let lastUsage = null;
  let finalReply = '';

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(currentMonth) }]
        },
        contents,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 2048
        }
      })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiErr = payload?.error?.message || `Error HTTP ${response.status} al contactar con Gemini`;
      throw new Error(apiErr);
    }

    lastUsage = payload.usageMetadata || lastUsage;
    const candidate = payload.candidates?.[0];
    const modelContent = candidate?.content;

    if (!modelContent || !Array.isArray(modelContent.parts)) {
      const blockReason = payload?.promptFeedback?.blockReason || candidate?.finishReason || 'sin contenido';
      throw new Error(`Gemini no devolvió respuesta (${blockReason}).`);
    }

    // Preservar el mensaje completo del modelo (incluyendo thoughtSignature e id de cada functionCall)
    contents.push(modelContent);

    const functionCalls = modelContent.parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    if (functionCalls.length === 0) {
      finalReply = modelContent.parts
        .filter((p) => typeof p.text === 'string')
        .map((p) => p.text)
        .join('\n')
        .trim();
      break;
    }

    const responseParts = [];
    for (const fc of functionCalls) {
      const toolName = fc.name;
      const toolArgs = fc.args || {};
      let toolResult;
      let status = 'ok';
      let summary = toolName;

      try {
        toolResult = await executeToolCall(toolName, toolArgs);
        summary = summarizeActionResult(toolName, toolArgs, toolResult);
        if (WRITE_TOOLS.has(toolName)) {
          dataMutated = true;
          logSecurityEvent({
            level: 'info',
            event: 'AI_TOOL_MUTATION',
            user: actorUser,
            ip,
            method: 'POST',
            path: `/api/ai/chat#${toolName}`,
            status: 200,
            meta: { tool: toolName, summary }
          });
        }
      } catch (err) {
        status = 'error';
        toolResult = { error: err.message };
        summary = `Error en ${toolName}: ${err.message}`;
      }

      actionsPerformed.push({
        tool: toolName,
        args: toolArgs,
        status,
        mutated: status === 'ok' && WRITE_TOOLS.has(toolName),
        summary
      });

      responseParts.push({
        functionResponse: {
          name: toolName,
          ...(fc.id ? { id: fc.id } : {}),
          response: { result: toolResult }
        }
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts
    });
  }

  if (!finalReply) {
    finalReply = 'He completado las operaciones solicitadas, pero no obtuve un resumen final del modelo.';
  }

  return {
    reply: finalReply,
    model,
    actionsPerformed,
    dataMutated,
    usage: lastUsage
  };
}
