'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { CurrencyId } from '@/constants/currencies'
import { Rates, RateId } from '@/constants/rates'
import { generateId, parseAmount } from '@/hooks/useBillSplitter'
import {
  DEFAULT_CATEGORIES,
  GOALS_CATEGORY_ID,
  admitsBudget,
  isSystemCategory,
} from '@/constants/walletCategories'
import { buildWalletDelta, isEmptyDelta } from '@/lib/wallet/delta'
import { BUDGET_SURPLUS_NOTE, isPlanTransfer, movementIdOf } from '@/lib/wallet/goalMovements'
import {
  computeLooseMoney,
  isAccountCurrencyLocked,
  isGoalCurrencyLocked,
  previewAccountRemoval,
  resolveLooseMoney,
  type AccountPlanMoney,
} from '@/lib/wallet/planMoney'
import { settleCarryover, type MonthCloseAllocation } from '@/lib/wallet/monthClose'
import { concludedKey, isCarryFixed, isMonthConcluded, templateBudgets } from '@/lib/wallet/templateSwitch'
import {
  DEFAULT_DISPLAY_CURRENCY,
  clearLegacyNetWorthCurrency,
  readLegacyNetWorthCurrency,
} from '@/lib/wallet/displayCurrency'
import { notify } from '@/lib/notify'
import {
  filterByRange,
  parseSigned,
  bsPerUnit,
  monthKey as monthKeyOf,
  normalize,
  resolveCommission,
  computeAccountFunds,
  computePlanWithdrawable,
  splitPlanTransfer,
  OVERDRAW_EPS,
  computeTotalsByCurrency,
  computeStats as computeStatsCore,
  budgetStatusForMonth as budgetStatusForMonthCore,
  DEFAULT_BUDGET_TEMPLATE_ID,
  type BudgetUsage,
} from '@/lib/wallet/compute'
import type { Grouping } from '@/lib/wallet/periods'

// Reexport de helpers compartidos para consumidores que los importan desde este módulo.
export { monthKey, formatMonthLabel } from '@/lib/wallet/compute'

/* ─── Tipos ─── */
export type TransactionType = 'income' | 'expense'

/** Cómo se interpreta el valor de una comisión: porcentaje del monto o monto fijo. */
export type CommissionType = 'percent' | 'fixed'

export interface Account {
  id: string
  name: string
  currency: CurrencyId
  openingBalance: string
  /** Clave de icono (ver ACCOUNT_ICON_MAP). Reutilizable entre cuentas. */
  icon: string
  /** Color personalizado (string CSS, p.ej. 'var(--wallet-green)'). Opcional → gris. */
  color?: string
  /** Comisión por defecto de la cuenta (valor); prellenada al crear movimientos. Opcional. */
  commission?: string
  /** Interpretación de `commission`: porcentaje o monto fijo. */
  commissionType?: CommissionType
  createdAt: string
}

export interface Category {
  id: string
  name: string
  kind: TransactionType
  icon: string
  color?: string
  isDefault?: boolean
}

export interface Transaction {
  id: string
  type: TransactionType
  accountId: string
  categoryId: string
  amount: string
  /** Comisión (costo) del movimiento: reduce el saldo de la cuenta. Opcional. */
  commission?: string
  /** Interpretación de `commission`: porcentaje del monto o monto fijo. */
  commissionType?: CommissionType
  note?: string
  date: string
  createdAt: string
  /** Ingreso que dejó un retiro de un plan (la parte sin cuenta): se deshace con ese retiro. */
  goalMovementId?: string
  /** Gasto que dejó completar este plan: eliminarlo devuelve el plan como estaba. */
  completedGoalId?: string
}

/** Fuente de tasa de un traspaso entre monedas distintas. */
export type TransferRateSource = RateId | 'custom'

export interface Transfer {
  id: string
  fromAccountId: string
  toAccountId: string
  /** Monto que sale de la cuenta origen (en su moneda). */
  fromAmount: string
  /** Monto que llega a la cuenta destino (en su moneda). */
  toAmount: string
  /** Sólo presente cuando origen y destino tienen monedas distintas. */
  rate?: { source: TransferRateSource; value: string }
  /** Comisión (costo) que paga la cuenta origen, sobre `fromAmount`. Opcional. */
  commission?: string
  /** Interpretación de `commission`: porcentaje de `fromAmount` o monto fijo. */
  commissionType?: CommissionType
  note?: string
  date: string
  createdAt: string
}

/** Plantilla de presupuesto: un grupo de presupuestos del usuario. */
export interface BudgetTemplate {
  id: string
  name: string
  /** Descripción muy corta, mostrada en la UI. */
  description?: string
  icon?: string
  color?: string
  /** La plantilla "Predeterminada", siempre presente. */
  isDefault?: boolean
  createdAt: string
}

export interface Budget {
  id: string
  /** Plantilla a la que pertenece el presupuesto. */
  templateId: string
  categoryId: string
  /** Mes al que aplica, formato 'YYYY-MM'. */
  month: string
  /** Estimado del mes (editable, independiente del extra). */
  limit: string
  currency: CurrencyId
  /** Sobrante/déficit arrastrado de meses anteriores (con signo). Independiente de `limit`. */
  carryover?: string
  /** Déficit arrastrado: lo que el cierre del mes anterior dejó como ya utilizado (positivo). */
  carriedDeficit?: string
}

/** Traspaso de presupuesto entre categorías al activar otra plantilla (queda en el feed). */
export interface BudgetTransfer {
  id: string
  /** Mes al que aplica, formato 'YYYY-MM'. */
  month: string
  fromTemplateId: string
  fromCategoryId: string
  toTemplateId: string
  toCategoryId: string
  /** Extra movido (con signo) al carryover del destino, en `currency`. */
  extra: string
  /** Gasto trasladado: cuenta como gastado en el destino, en `currency`. */
  spent: string
  /** Moneda del presupuesto destino. */
  currency: CurrencyId
  date: string
  createdAt: string
}

/** Entrada de un traspaso al activar una plantilla (montos en la moneda del destino). */
export interface BudgetTransferInput {
  fromCategoryId: string
  toCategoryId: string
  extra: number
  spent: number
  currency: CurrencyId
  /** Extra que sale del origen, en la moneda del origen. Si falta, es `extra`. */
  sourceExtra?: number
}

/** Plan de ahorro: una alcancía, con Meta o sin ella. No está atado a un mes. */
export interface Goal {
  id: string
  name: string
  currency: CurrencyId
  /** La Meta, opcional. Alcanzarla no cierra el plan. */
  target?: string
  /** Descripción opcional (máx. 300 caracteres). */
  description?: string
  icon?: string
  color?: string
  createdAt: string
  /**
   * Plan completado: su dinero se gastó (un gasto por cuenta en «Planes de ahorro») y
   * deja de mostrarse. Sus aportes se conservan para poder deshacerlo.
   */
  completedAt?: string
}

/** Movimiento de dinero hacia/desde un plan de ahorro (misma moneda que el plan). */
export interface GoalContribution {
  id: string
  goalId: string
  /** Cuenta afectada (misma moneda que el plan). undefined = Dinero sin cuenta, de datos viejos. */
  accountId?: string
  /** Monto en la moneda del plan. Positivo = aporta; negativo = retira. */
  amount: string
  note?: string
  date: string
  createdAt: string
  /** Agrupa las partes de un mismo aporte o retiro (sin valor = el aporte es su propio movimiento). */
  movementId?: string
}

export interface ShoppingList {
  id: string
  name: string
  icon?: string
  color?: string
  createdAt: string
  /** Override de la moneda del Precio total de esta lista. */
  totalCurrencyOverride?: CurrencyId
}

export interface ShoppingPurchase {
  accountId: string
  cost: string
  rate?: { source: TransferRateSource; value: string }
  transactionId: string
  date: string
}

export interface ShoppingListItem {
  id: string
  listId: string
  title: string
  description?: string
  price: string
  currency: CurrencyId
  /** Prioridad 1 (alta) a 4 (baja). Obligatoria; por defecto 4. */
  priority: number
  /**
   * Categoría de gasto del producto. Opcional mientras está pendiente: es una
   * intención. Una vez comprado siempre coincide con la categoría de su
   * transacción, y es por ella que el gasto entra en el presupuesto de esa
   * categoría **del mes de la compra**.
   */
  categoryId?: string
  purchased: boolean
  purchase?: ShoppingPurchase
  createdAt: string
}

/**
 * Qué implica deshacer una compra. Es lo que la UI muestra antes de confirmar y lo
 * que `undoPurchase` aplica después.
 */
export type UndoPurchasePlan =
  /** El producto no estaba comprado: no hay nada que deshacer. */
  | { kind: 'none' }
  /** Se borra el gasto y ya: el mes no se concluyó o la categoría no tiene presupuesto. */
  | { kind: 'plain' }
  /**
   * El mes de la compra ya se concluyó y su categoría tiene presupuesto este mes: el
   * monto liberado puede volver como extra a ese presupuesto.
   */
  | {
      kind: 'carryover'
      budgetId: string
      amount: number
      currency: CurrencyId
      categoryName: string
      /** Mes 'YYYY-MM' de la compra. */
      month: string
    }
  /** Habría que devolverlo como extra, pero falta la tasa para convertirlo. */
  | { kind: 'ratesMissing' }

/** Qué pasó al deshacer una compra, para que la UI lo pueda contar. */
export type UndoPurchaseResult =
  | Exclude<UndoPurchasePlan, { kind: 'carryover' }>
  /** Además, el monto liberado volvió como extra al presupuesto de este mes. */
  | { kind: 'carryover'; amount: number; currency: CurrencyId }
  /** Se eligió descartar: el gasto se borró y el extra no se devolvió. */
  | { kind: 'discarded'; amount: number; currency: CurrencyId }

export type TimeRange = '1m' | '6m' | '1y' | 'all'

export interface WalletState {
  accounts: Account[]
  transactions: Transaction[]
  transfers: Transfer[]
  categories: Category[]
  budgets: Budget[]
  budgetTemplates: BudgetTemplate[]
  budgetTransfers: BudgetTransfer[]
  goals: Goal[]
  goalContributions: GoalContribution[]
  shoppingLists: ShoppingList[]
  shoppingItems: ShoppingListItem[]
  /** Meses 'YYYY-MM' cuyo presupuesto ya fue concluido (no se vuelve a avisar). */
  concludedMonths: string[]
  /**
   * Categorías por defecto que el usuario borró. Sin esta lápida, `mergeCategories`
   * las volvería a sembrar en cada carga y la categoría reaparecería.
   */
  deletedDefaultCategories: string[]
  /** Plantilla de presupuesto activa (sus presupuestos son los del mes visibles). */
  activeBudgetTemplateId: string
  /** Moneda de visualización preferida: el default de todos los bloques que convierten. */
  displayCurrency: CurrencyId
  /** Override de la moneda del Patrimonio neto. */
  netWorthCurrencyOverride?: CurrencyId
  /** Tasa USD usada para normalizar estadísticas (bcvUsd o binanceUsdAvg). */
  statsRateSource: RateId
  timeRange: TimeRange
}

/* ─── Tipos derivados ─── */
export interface AccountBalance {
  accountId: string
  currency: CurrencyId
  /** **Saldo de la cuenta**: lo que diría el banco. Las metas no entran (ADR 0002). */
  balance: number
}

/** Las tres cifras de una cuenta. `balance` siempre es `available + inGoals`. */
export interface AccountFunds extends AccountBalance {
  /** **En planes**: lo que esta cuenta tiene apartado en planes de ahorro. */
  inGoals: number
  /** **Disponible**: lo que el usuario puede gastar hoy de esta cuenta. */
  available: number
}

export interface GoalBalance {
  goalId: string
  currency: CurrencyId
  balance: number
}

export interface CategorySummaryRow {
  categoryId: string
  name: string
  icon: string
  color?: string
  kind: TransactionType
  total: number
}

export interface PeriodPoint {
  /** Clave del periodo de la Agrupación: lunes de la semana, mes o trimestre. */
  period: string
  label: string
  income: number
  expense: number
}

export interface BudgetStatusRow {
  budget: Budget
  categoryName: string
  categoryIcon: string
  /** Color asignado por el usuario a la categoría (para mostrar el icono en su color). */
  categoryColor?: string
  actual: number
  /** Estimado del mes. */
  limit: number
  /** Extra arrastrado (con signo). */
  carryover: number
  /** Déficit arrastrado, ya incluido en `actual`. */
  carriedDeficit: number
  /** Disponible real = limit + carryover. */
  effectiveLimit: number
  ratio: number
  isOver: boolean
}

/** Punto de la serie de patrimonio neto acumulado por mes (normalizado). */
export interface NetWorthPoint {
  period: string
  label: string
  value: number
}

export interface StatsBundle {
  incomeVsExpense: { income: number; expense: number }
  categorySummary: CategorySummaryRow[]
  /** Ingresos y gastos por periodo del rango (semana, mes o trimestre según `grouping`). */
  periodSeries: PeriodPoint[]
  netWorth: number
  /** Patrimonio neto acumulado al cierre de cada periodo del rango. */
  netWorthSeries: NetWorthPoint[]
  /** Presupuestos del mes actual (los de la pestaña Presupuestos). */
  budgetStatus: BudgetStatusRow[]
  /** Presupuesto vs gastado sumando los meses del rango (ver `budgetStatusForRange`). */
  budgetRange: BudgetStatusRow[]
  /** Uso del presupuesto en el rango. */
  budgetUsage: BudgetUsage
  grouping: Grouping
  /** false si falta alguna tasa necesaria para normalizar (ej. '---'). */
  ratesAvailable: boolean
}

/* ─── Almacenamiento ─── */
/** Clave del localStorage legado (previo a la nube). Reutilizada por la migración. */
export const WALLET_STORAGE_KEY = 'bolivar_wallet_v1'

export { DEFAULT_BUDGET_TEMPLATE_ID } from '@/lib/wallet/compute'

/** Plantilla por defecto sembrada en la primera carga (id fijo, como las categorías). */
export const DEFAULT_BUDGET_TEMPLATE: BudgetTemplate = {
  id: DEFAULT_BUDGET_TEMPLATE_ID,
  name: 'Predeterminada',
  isDefault: true,
  // Fecha fija: el sembrado es idempotente y no genera churn de sync.
  createdAt: '1970-01-01T00:00:00.000Z',
}

export const DEFAULT_STATE: WalletState = {
  accounts: [],
  transactions: [],
  transfers: [],
  categories: DEFAULT_CATEGORIES,
  budgets: [],
  budgetTemplates: [DEFAULT_BUDGET_TEMPLATE],
  budgetTransfers: [],
  goals: [],
  goalContributions: [],
  shoppingLists: [],
  shoppingItems: [],
  concludedMonths: [],
  deletedDefaultCategories: [],
  displayCurrency: DEFAULT_DISPLAY_CURRENCY,
  statsRateSource: 'bcvUsd',
  timeRange: '1m',
  activeBudgetTemplateId: DEFAULT_BUDGET_TEMPLATE_ID,
}

/**
 * Garantiza el invariante de plantillas: existe la plantilla por defecto, la activa es
 * válida, y todo presupuesto tiene `templateId` (los legados se asignan a la activa).
 */
export function normalizeTemplates(state: WalletState): WalletState {
  const templates =
    state.budgetTemplates.length > 0 ? state.budgetTemplates : [DEFAULT_BUDGET_TEMPLATE]
  const hasDefault = templates.some((t) => t.id === DEFAULT_BUDGET_TEMPLATE_ID)
  const budgetTemplates = hasDefault ? templates : [DEFAULT_BUDGET_TEMPLATE, ...templates]
  const activeBudgetTemplateId = budgetTemplates.some((t) => t.id === state.activeBudgetTemplateId)
    ? state.activeBudgetTemplateId
    : DEFAULT_BUDGET_TEMPLATE_ID
  const budgets = state.budgets.some((b) => !b.templateId)
    ? state.budgets.map((b) => (b.templateId ? b : { ...b, templateId: DEFAULT_BUDGET_TEMPLATE_ID }))
    : state.budgets
  return { ...state, budgetTemplates, activeBudgetTemplateId, budgets }
}

/**
 * Anota que una categoría por defecto fue borrada, para que no se vuelva a sembrar.
 * Las categorías del usuario no necesitan lápida: no se siembran.
 */
function tombstoneDefault(deleted: string[], id: string): string[] {
  if (deleted.includes(id)) return deleted
  if (!DEFAULT_CATEGORIES.some((c) => c.id === id)) return deleted
  return [...deleted, id]
}

/**
 * Descarta la categoría de los productos cuya categoría ya no existe (p. ej. se
 * borró desde otro dispositivo). Sin esto quedarían apuntando al vacío.
 */
export function normalizeShoppingCategories(state: WalletState): WalletState {
  const ids = new Set(state.categories.map((c) => c.id))
  if (!state.shoppingItems.some((it) => it.categoryId && !ids.has(it.categoryId))) return state
  return {
    ...state,
    shoppingItems: state.shoppingItems.map((it) =>
      it.categoryId && !ids.has(it.categoryId) ? { ...it, categoryId: undefined } : it
    ),
  }
}

/**
 * Combina las categorías guardadas con las por defecto: refresca la definición
 * (nombre/ícono/color) de las categorías por defecto desde el código, conserva las
 * creadas por el usuario y anexa cualquier categoría por defecto nueva.
 */
export function mergeCategories(
  stored: Category[] | undefined,
  deletedDefaults: string[] = []
): Category[] {
  // Una categoría del sistema no se puede borrar: una lápida de antes no cuenta.
  const staysDeleted = (id: string) => deletedDefaults.includes(id) && !isSystemCategory(id)
  if (!stored || stored.length === 0) {
    return deletedDefaults.length === 0
      ? DEFAULT_CATEGORIES
      : DEFAULT_CATEGORIES.filter((c) => !staysDeleted(c.id))
  }
  const defaultsById = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]))
  const merged = stored.map((c) => {
    const def = defaultsById.get(c.id)
    return def ? { ...c, ...def } : c
  })
  for (const def of DEFAULT_CATEGORIES) {
    // Una categoría por defecto que el usuario borró no se vuelve a sembrar.
    if (staysDeleted(def.id)) continue
    if (!merged.some((c) => c.id === def.id)) merged.push(def)
  }
  return merged
}

/**
 * La categoría con la que se registra el gasto de una compra: la preferida si
 * existe y es de gasto, si no «Compras», si no la primera de gasto que haya.
 * Filtrar por `kind` evita que un id inválido o de ingreso ensucie el gasto.
 */
export function resolveExpenseCategory(
  categories: Category[],
  preferred?: string
): Category | undefined {
  const expense = (id?: string) => categories.find((c) => c.id === id && c.kind === 'expense')
  return expense(preferred) ?? expense('cat_shopping') ?? categories.find((c) => c.kind === 'expense')
}

/**
 * Convierte el monto de un traspaso entre cuentas.
 * - Misma moneda: idéntico.
 * - Con VES: `rateValue` = Bs. por unidad extranjera (VES→ext: /rate, ext→VES: *rate).
 * - Extranjera↔extranjera: `rateValue` = unidades destino por 1 unidad origen.
 */
export function convertTransferAmount(
  amount: number,
  fromCur: CurrencyId,
  toCur: CurrencyId,
  rateValue: number
): number {
  if (fromCur === toCur) return amount
  if (rateValue <= 0) return 0
  if (fromCur === 'VES') return amount / rateValue
  if (toCur === 'VES') return amount * rateValue
  return amount * rateValue
}

/**
 * Calcula qué implica deshacer la compra de `itemId`.
 *
 * Si el mes de la compra ya se concluyó, el sobrante de ese mes se calculó y se
 * **guardó** como un número fijo (`concludeBudgetMonth`), así que borrar el gasto
 * después no lo recalcula: habrías arrastrado de menos. El monto liberado puede
 * volver como extra al presupuesto de esa categoría del mes actual, que es donde
 * termina la cadena de arrastres. Si esa categoría no tiene presupuesto este mes,
 * solo se deshace el movimiento.
 *
 * Si el mes no se concluyó no hay nada que corregir: el presupuesto de ese mes
 * recalcula su gastado solo, y añadir extra lo contaría dos veces.
 */
export function planUndoPurchase(s: WalletState, itemId: string, rates: Rates): UndoPurchasePlan {
  const item = s.shoppingItems.find((it) => it.id === itemId)
  if (!item?.purchased || !item.purchase) return { kind: 'none' }

  const tx = s.transactions.find((t) => t.id === item.purchase!.transactionId)
  const account = tx ? s.accounts.find((a) => a.id === tx.accountId) : undefined
  const month = monthKeyOf(item.purchase.date)
  const currentMonth = monthKeyOf(new Date())
  if (!tx || !account || month === currentMonth || !isCarryFixed(s, month)) {
    return { kind: 'plain' }
  }

  const budget = s.budgets.find(
    (b) =>
      b.templateId === s.activeBudgetTemplateId &&
      b.categoryId === tx.categoryId &&
      b.month === currentMonth
  )
  if (!budget) return { kind: 'plain' }

  const amount = normalize(
    parseAmount(tx.amount),
    account.currency,
    budget.currency,
    rates,
    s.statsRateSource
  )
  // `normalize` devuelve 0 si falta la tasa: no inventamos un extra de 0.
  if (amount <= 0) return { kind: 'ratesMissing' }
  return {
    kind: 'carryover',
    budgetId: budget.id,
    amount,
    currency: budget.currency,
    categoryName: s.categories.find((c) => c.id === tx.categoryId)?.name ?? 'esa categoría',
    month,
  }
}

/**
 * Corrección al extra arrastrado por cambiar un gasto de un mes ya concluido.
 * `amount` va con signo y en la moneda del presupuesto: positivo devuelve extra
 * (se gastó menos de lo que se contó al concluir), negativo lo quita.
 */
export interface CarryoverCorrection {
  budgetId: string
  amount: number
  currency: CurrencyId
  categoryName: string
  /** Mes 'YYYY-MM' del gasto que se corrige. */
  month: string
}

export interface TransactionChangePlan {
  corrections: CarryoverCorrection[]
  /** Había una corrección que calcular pero falta la tasa: no se inventa un extra de 0. */
  ratesMissing: boolean
}

/**
 * Qué implica cambiar (`patch`) o eliminar (`patch = null`) una transacción respecto
 * a los extras ya arrastrados. Es la misma regla que `planUndoPurchase`, generalizada:
 * al concluir un mes su sobrante se guardó como número fijo, así que cambiar o borrar
 * después un gasto de ese mes lo deja desfasado. La diferencia entre lo que el gasto
 * pesaba antes y lo que pesa ahora, por (categoría, mes concluido), vuelve como extra
 * al presupuesto de esa categoría del mes actual, donde termina la cadena de arrastres.
 * Los meses sin concluir no necesitan nada: su presupuesto recalcula el gastado solo.
 */
export function planTransactionChange(
  s: WalletState,
  txId: string,
  patch: Partial<Transaction> | null,
  rates: Rates
): TransactionChangePlan {
  const none = { corrections: [], ratesMissing: false }
  const old = s.transactions.find((t) => t.id === txId)
  if (!old) return none
  const next: Transaction | null = patch ? { ...old, ...patch } : null
  const currentMonth = monthKeyOf(new Date())

  const spend = (tx: Transaction | null) =>
    tx && tx.type === 'expense'
      ? {
          categoryId: tx.categoryId,
          month: monthKeyOf(tx.date),
          amount: parseAmount(tx.amount),
          currency: s.accounts.find((a) => a.id === tx.accountId)?.currency,
        }
      : null
  const before = spend(old)
  const after = spend(next)

  const keys = new Map<string, { categoryId: string; month: string }>()
  for (const e of [before, after]) if (e) keys.set(`${e.categoryId}|${e.month}`, e)

  const corrections: CarryoverCorrection[] = []
  let ratesMissing = false
  for (const { categoryId, month } of keys.values()) {
    if (month === currentMonth || !isCarryFixed(s, month)) continue
    const budget = s.budgets.find(
      (b) =>
        b.templateId === s.activeBudgetTemplateId &&
        b.categoryId === categoryId &&
        b.month === currentMonth
    )
    if (!budget) continue

    let missing = false
    const weight = (e: ReturnType<typeof spend>) => {
      // Un gasto cuya cuenta ya no existe no cuenta en ningún presupuesto.
      if (!e || e.categoryId !== categoryId || e.month !== month || !e.currency) return 0
      const v = normalize(e.amount, e.currency, budget.currency, rates, s.statsRateSource)
      if (v <= 0 && e.amount > 0) missing = true
      return v
    }
    const delta = weight(before) - weight(after)
    if (missing) {
      ratesMissing = true
      continue
    }
    if (Math.abs(delta) < 1e-9) continue
    corrections.push({
      budgetId: budget.id,
      amount: delta,
      currency: budget.currency,
      categoryName: s.categories.find((c) => c.id === categoryId)?.name ?? 'esa categoría',
      month,
    })
  }
  return { corrections, ratesMissing }
}

/** Resultado de cambiar o eliminar un movimiento o traspaso. */
export type MutationResult =
  | { ok: true }
  | {
      ok: false
      /**
       * `overdraw`: dejaría una cuenta en negativo. `locked`: toca el dinero de un gasto
       * que es la compra de un producto. `invalid`: datos que no cuadran. `missing`: ya no existe.
       * `planOverdraw`: dejaría un plan de ahorro en negativo. `completedPlan`: toca un plan
       * completado, cuyo dinero ya se gastó.
       */
      reason: 'overdraw' | 'locked' | 'invalid' | 'missing' | 'planOverdraw' | 'completedPlan'
    }

/** Cómo aplicar las correcciones de `planTransactionChange`. */
export interface TransactionChangeOptions {
  rates: Rates
  addExtra: boolean
}

/** El producto cuya compra es esta transacción, si lo hay. */
export function linkedShoppingItem(s: WalletState, txId: string): ShoppingListItem | undefined {
  return s.shoppingItems.find((it) => it.purchase?.transactionId === txId)
}

/**
 * Suma `amount` al arrastre con que arrancó un presupuesto, neteado con su Déficit
 * arrastrado: el extra nunca queda negativo, lo que falta pasa a déficit.
 */
function addToCarry(b: Budget, amount: number): Budget {
  return { ...b, ...settleCarryover(parseSigned(b.carryover) - parseSigned(b.carriedDeficit) + amount) }
}

function sumDeficits(a: string | undefined, b: string | undefined): string | undefined {
  const n = parseSigned(a) + parseSigned(b)
  return n > 0 ? String(n) : undefined
}

/** Datos de un aporte o retiro entre una cuenta y un plan de ahorro. */
export interface AccountGoalMoveParams {
  goalId: string
  accountId: string
  amount: string
  direction: 'in' | 'out'
  note?: string
  date: string
}

/** Datos de un movimiento entre planes: sale de `goalId` y entra a `toGoalId`. */
export interface PlanTransferParams {
  goalId: string
  toGoalId: string
  amount: string
  direction: 'transfer'
  note?: string
  date: string
}

export type GoalMoveParams = AccountGoalMoveParams | PlanTransferParams

function availableIn(s: WalletState, accountId: string): number {
  return (
    computeAccountFunds({
      accounts: s.accounts,
      transactions: s.transactions,
      transfers: s.transfers,
      goalContributions: s.goalContributions,
      goals: s.goals,
    }).find((f) => f.accountId === accountId)?.available ?? 0
  )
}

/** Alguna de esas cuentas queda en negativo y además peor que antes. */
function overdraws(before: WalletState, after: WalletState, accountIds: Iterable<string>): boolean {
  for (const id of new Set(accountIds)) {
    const a = availableIn(after, id)
    if (a < -OVERDRAW_EPS && a < availableIn(before, id) - OVERDRAW_EPS) return true
  }
  return false
}

/** Lo que cada cuenta tiene en cada plan (el Dinero sin cuenta va aparte). */
function savedByPlanAndAccount(s: WalletState): Map<string, number> {
  const saved = new Map<string, number>()
  for (const c of s.goalContributions) {
    const key = JSON.stringify([c.goalId, c.accountId ?? null])
    saved.set(key, (saved.get(key) ?? 0) + parseSigned(c.amount))
  }
  return saved
}

/** Algún plan queda debiendo dinero de una cuenta, y además más que antes. */
function overdrawsPlan(before: WalletState, after: WalletState): boolean {
  const prev = savedByPlanAndAccount(before)
  for (const [key, amount] of savedByPlanAndAccount(after)) {
    if (amount < -OVERDRAW_EPS && amount < (prev.get(key) ?? 0) - OVERDRAW_EPS) return true
  }
  return false
}

/** Un movimiento entre planes no se toca si uno de ellos está completado: ya se gastó. */
function isLockedPlanTransfer(s: WalletState, movementId: string): boolean {
  const parts = s.goalContributions.filter((c) => movementIdOf(c) === movementId)
  return (
    isPlanTransfer(parts) &&
    parts.some((c) => s.goals.find((g) => g.id === c.goalId)?.completedAt)
  )
}

/** El estado sin un aporte o retiro: sus partes y el ingreso que dejó, si lo hubo. */
function withoutGoalMovement(s: WalletState, movementId: string): WalletState {
  return {
    ...s,
    goalContributions: s.goalContributions.filter((c) => movementIdOf(c) !== movementId),
    transactions: s.transactions.filter((t) => t.goalMovementId !== movementId),
  }
}

/** Cuentas que toca un aporte o retiro (la del aporte y la del ingreso que dejó). */
function goalMovementAccounts(s: WalletState, movementId: string): string[] {
  return [
    ...s.goalContributions.filter((c) => movementIdOf(c) === movementId && c.accountId).map((c) => c.accountId!),
    ...s.transactions.filter((t) => t.goalMovementId === movementId).map((t) => t.accountId),
  ]
}

/**
 * Las partes de un movimiento entre planes: lo que sale de uno entra al otro con la misma
 * cuenta de origen, así que ninguna cuenta cambia. `null` si no se puede.
 */
function planTransferMove(
  s: WalletState,
  p: PlanTransferParams,
  movementId: string
): GoalContribution[] | null {
  const from = s.goals.find((g) => g.id === p.goalId)
  const to = s.goals.find((g) => g.id === p.toGoalId)
  if (!from || !to || from.id === to.id || from.completedAt || to.completedAt) return null
  if (from.currency !== to.currency) return null
  const parts = splitPlanTransfer(s.goalContributions, from.id, parseAmount(p.amount))
  if (!parts) return null

  const shared = {
    note: p.note?.trim() || undefined,
    date: p.date,
    createdAt: new Date().toISOString(),
    movementId,
  }
  return parts.flatMap(({ accountId, amount }) => [
    { ...shared, id: generateId(), goalId: from.id, accountId, amount: String(-amount) },
    { ...shared, id: generateId(), goalId: to.id, accountId, amount: String(amount) },
  ])
}

/**
 * Las partes de un aporte, retiro o movimiento entre planes, validadas contra `s`. Un retiro
 * solo saca lo que esa cuenta aportó. `null` si no se puede.
 */
function planGoalMove(
  s: WalletState,
  p: GoalMoveParams,
  movementId: string
): GoalContribution[] | null {
  if (p.direction === 'transfer') return planTransferMove(s, p, movementId)
  const value = parseAmount(p.amount)
  if (value <= 0) return null
  const goal = s.goals.find((g) => g.id === p.goalId)
  const account = s.accounts.find((a) => a.id === p.accountId)
  if (!goal || goal.completedAt || !account || goal.currency !== account.currency) return null
  const limit =
    p.direction === 'in'
      ? availableIn(s, account.id)
      : computePlanWithdrawable(s.goalContributions, goal.id, account.id)
  if (value - limit > OVERDRAW_EPS) return null
  return [
    {
      id: generateId(),
      goalId: goal.id,
      accountId: account.id,
      amount: String(p.direction === 'in' ? value : -value),
      note: p.note?.trim() || undefined,
      date: p.date,
      createdAt: new Date().toISOString(),
      movementId,
    },
  ]
}

/** Suma las correcciones al arrastre de sus presupuestos (acumula si se repiten). */
function applyCorrections(budgets: Budget[], corrections: CarryoverCorrection[]): Budget[] {
  if (corrections.length === 0) return budgets
  const byId = new Map<string, number>()
  for (const c of corrections) byId.set(c.budgetId, (byId.get(c.budgetId) ?? 0) + c.amount)
  return budgets.map((b) => (byId.has(b.id) ? addToCarry(b, byId.get(b.id)!) : b))
}

/* ─── Hook ─── */
/** Tipo del valor devuelto por useWallet, útil para tipar props de componentes hijos. */
export type WalletApi = ReturnType<typeof useWallet>


/** Lo ahorrado en un Plan de ahorro: el tope de lo que se puede retirar de él. */
function goalSavedOf(goalId: string, contributions: readonly GoalContribution[]): number {
  let saved = 0
  for (const gc of contributions) {
    if (gc.goalId === goalId) saved += parseSigned(gc.amount)
  }
  return saved
}

export function useWallet() {
  const [isMounted, setIsMounted] = useState(false)
  const [state, setState] = useState<WalletState>(DEFAULT_STATE)
  const [loadError, setLoadError] = useState(false)
  const [syncError, setSyncError] = useState(false)
  // Contador que aumenta tras cada sync exitoso; los tabs con endpoints dedicados
  // lo usan como señal para re-consultar sus datos ya persistidos.
  const [syncedVersion, setSyncedVersion] = useState(0)

  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Último estado confirmado en la nube; base para calcular el delta a persistir.
  const lastSyncedRef = useRef<WalletState | null>(null)
  // Cola para serializar las escrituras y evitar solapamientos.
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve())

  // Aplica el estado cargado desde la nube: hidrata `state` (con defaults sembrados)
  // y fija la base de sync a lo que realmente hay en la nube.
  const applyLoaded = useCallback((loaded: Partial<WalletState>) => {
    const merged: WalletState = {
      ...DEFAULT_STATE,
      ...loaded,
      // Backfill: cuentas guardadas antes de tener icono → 'wallet'
      accounts: (loaded.accounts ?? []).map((a) => ({ ...a, icon: a.icon ?? 'wallet' })),
      transactions: loaded.transactions ?? [],
      transfers: loaded.transfers ?? [],
      // Refresca las categorías por defecto (por id) desde el código y conserva
      // las del usuario; si no hay ninguna guardada, siembra las por defecto.
      categories: mergeCategories(loaded.categories, loaded.deletedDefaultCategories ?? []),
      budgets: (loaded.budgets ?? []).filter((b) => admitsBudget(b.categoryId)),
      budgetTemplates: loaded.budgetTemplates ?? [],
      budgetTransfers: loaded.budgetTransfers ?? [],
      goals: loaded.goals ?? [],
      goalContributions: loaded.goalContributions ?? [],
      shoppingLists: loaded.shoppingLists ?? [],
      shoppingItems: loaded.shoppingItems ?? [],
      concludedMonths: loaded.concludedMonths ?? [],
      deletedDefaultCategories: loaded.deletedDefaultCategories ?? [],
      activeBudgetTemplateId: loaded.activeBudgetTemplateId ?? DEFAULT_BUDGET_TEMPLATE_ID,
      // La moneda de patrimonio vivía en localStorage antes de la nube. Si el perfil
      // aún no tiene override, se sube la elección vieja; la clave se borra al sincronizar.
      netWorthCurrencyOverride:
        loaded.netWorthCurrencyOverride ?? readLegacyNetWorthCurrency(localStorage) ?? undefined,
    }
    // Base = lo que realmente hay en la nube (sin sembrados del código), para que el
    // primer sync inserte cualquier default nuevo (categorías / plantilla por defecto).
    lastSyncedRef.current = {
      ...DEFAULT_STATE,
      ...loaded,
      categories: loaded.categories ?? [],
      budgetTemplates: loaded.budgetTemplates ?? [],
      // '' fuerza el push del puntero activo si la nube aún no lo tiene.
      activeBudgetTemplateId: loaded.activeBudgetTemplateId ?? '',
    }
    setState(normalizeShoppingCategories(normalizeTemplates(merged)))
  }, [])

  // Carga (o recarga) la billetera desde nuestra API. Devuelve false si no hay sesión.
  const hydrate = useCallback(async (): Promise<boolean> => {
    const res = await fetch('/api/wallet/state')
    if (res.status === 401) return false // sin sesión
    if (!res.ok) throw new Error('No se pudo cargar la billetera')
    const loaded = (await res.json()) as Partial<WalletState>
    applyLoaded(loaded)
    return true
  }, [applyLoaded])

  // Hidratar desde nuestra API al montar (el cliente no habla con Supabase directo;
  // el middleware protege /billetera, así que aquí hay sesión).
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        await hydrate()
      } catch (e) {
        console.error('[wallet load]', e)
        if (!cancelled) {
          setLoadError(true)
          notify.error('No se pudo cargar tu billetera', 'Intenta recargar la página.')
        }
      } finally {
        if (!cancelled) setIsMounted(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrate])

  // Persistir en la nube el delta respecto al último estado confirmado, vía /api/wallet/sync.
  useEffect(() => {
    if (!isMounted) return
    const base = lastSyncedRef.current
    if (!base) return
    const snapshot = state
    if (snapshot === base) return

    syncQueueRef.current = syncQueueRef.current.then(async () => {
      const from = lastSyncedRef.current
      if (!from || from === snapshot) return
      const delta = buildWalletDelta(from, snapshot)
      if (isEmptyDelta(delta)) {
        lastSyncedRef.current = snapshot
        return
      }
      try {
        const res = await fetch('/api/wallet/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(delta),
        })
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error || 'sync failed')
        }
        lastSyncedRef.current = snapshot
        clearLegacyNetWorthCurrency(localStorage)
        setSyncError(false)
        setSyncedVersion((v) => v + 1)
      } catch (e) {
        console.error('[wallet sync]', e)
        setSyncError(true)
        const msg = e instanceof Error ? e.message : ''
        notify.error(
          'No se pudieron guardar los cambios',
          msg && msg !== 'sync failed' ? msg : 'Se reintentará automáticamente.'
        )
      }
    })
  }, [state, isMounted])

/**
   * **Disponible** de una cuenta en un estado dado: lo que se puede gastar de ella.
   * Es la cifra contra la que se valida cualquier débito, porque el dinero apartado
   * en metas no se puede gastar sin retirarlo antes (ADR 0002).
   */
  const accountAvailableOf = useCallback((accountId: string, s: WalletState): number => {
    const found = computeAccountFunds({
      accounts: s.accounts,
      transactions: s.transactions,
      transfers: s.transfers,
      goalContributions: s.goalContributions,
      goals: s.goals,
    }).find((b) => b.accountId === accountId)
    return found?.available ?? 0
  }, [])

  /* ── Cuentas ── */
  const addAccount = useCallback(
    (
      name: string,
      currency: CurrencyId,
      openingBalance: string,
      icon = 'wallet',
      color?: string,
      commission?: string,
      commissionType?: CommissionType
    ) => {
      const trimmed = name.trim()
      if (!trimmed) return
      setState((s) => ({
        ...s,
        accounts: [
          ...s.accounts,
          {
            id: generateId(),
            name: trimmed,
            currency,
            openingBalance: openingBalance || '0',
            icon,
            color,
            commission: commission || undefined,
            commissionType: commission ? commissionType : undefined,
            createdAt: new Date().toISOString(),
          },
        ],
      }))
    },
    []
  )

  const updateAccount = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<Account, 'name' | 'currency' | 'openingBalance' | 'icon' | 'color' | 'commission' | 'commissionType'>
      >
    ) => {
      setState((s) => ({
        ...s,
        accounts: s.accounts.map((a) =>
          a.id === id
            ? { ...a, ...patch, currency: isAccountCurrencyLocked(s, id) ? a.currency : (patch.currency ?? a.currency) }
            : a
        ),
      }))
    },
    []
  )

  /**
   * Fija el saldo mostrado de una cuenta a `targetBalance` ajustando `openingBalance`
   * (saldo como variable): dado que el saldo = openingBalance + Σmovimientos, se calcula
   * openingBalance = targetBalance − Σmovimientos, de modo que el saldo pase a `targetBalance`
   * y los movimientos posteriores lo sigan afectando desde ahí. Se rechaza bajarlo por
   * debajo de lo que la cuenta tiene En planes: su Disponible quedaría en negativo.
   */
  const setAccountBalance = useCallback((id: string, targetBalance: number): boolean => {
    const funds = computeAccountFunds(stateRef.current).find((f) => f.accountId === id)
    if (!funds) return false
    const lowers = targetBalance < funds.balance - OVERDRAW_EPS
    if (lowers && targetBalance < funds.inGoals - OVERDRAW_EPS) return false
    setState((s) => {
      const account = s.accounts.find((a) => a.id === id)
      if (!account) return s
      let movements = 0
      for (const tx of s.transactions) {
        if (tx.accountId !== id) continue
        const amt = parseAmount(tx.amount)
        movements += tx.type === 'income' ? amt : -amt
        movements -= resolveCommission(amt, tx.commission, tx.commissionType)
      }
      for (const tr of s.transfers) {
        if (tr.fromAccountId === id) {
          movements -= parseAmount(tr.fromAmount)
          movements -= resolveCommission(parseAmount(tr.fromAmount), tr.commission, tr.commissionType)
        }
        if (tr.toAccountId === id) movements += parseAmount(tr.toAmount)
      }
      const newOpening = targetBalance - movements
      return {
        ...s,
        accounts: s.accounts.map((a) =>
          a.id === id ? { ...a, openingBalance: String(newOpening) } : a
        ),
      }
    })
    return true
  }, [])

  /**
   * Elimina la cuenta y, en cascada, sus transacciones y traspasos asociados. Lo que tiene
   * En planes se pasa a otra cuenta o se quita de los planes (`planMoney`, obligatorio si
   * tiene algo). Se rechaza si dejaría otra cuenta en negativo.
   *
   * Los productos que se pagaron con esta cuenta vuelven a pendientes: su gasto se
   * borra junto con la cuenta, y dejarlos como comprados sería un producto pagado
   * sin pago (cuenta en el Precio total, fuera del Restante por pagar). Conservan su
   * categoría, así que al reconfirmarlos vienen prellenados.
   */
  const removeAccount = useCallback((id: string, planMoney?: AccountPlanMoney): boolean => {
    const s0 = stateRef.current
    const account = s0.accounts.find((a) => a.id === id)
    if (!account) return false
    if (planMoney?.kind === 'reassign') {
      const target = s0.accounts.find((a) => a.id === planMoney.accountId)
      if (!target || target.id === id || target.currency !== account.currency) return false
    }
    const choice = planMoney ?? { kind: 'remove' }
    const { plans, shortfalls } = previewAccountRemoval(s0, id, choice)
    if (shortfalls.length > 0 || (plans.length > 0 && !planMoney)) return false
    setState((s) => previewAccountRemoval(s, id, choice).next)
    return true
  }, [])

  /* ── Transacciones ── */
  const addTransaction = useCallback(
    (tx: {
      type: TransactionType
      accountId: string
      categoryId: string
      amount: string
      commission?: string
      commissionType?: CommissionType
      note?: string
      date: string
    }): boolean => {
      if (parseAmount(tx.amount) <= 0 || !tx.accountId || !tx.categoryId) return false
      const s = stateRef.current
      const amt = parseAmount(tx.amount)
      const commission = resolveCommission(amt, tx.commission, tx.commissionType)
      const delta = tx.type === 'income' ? amt - commission : -(amt + commission)
      if (delta < 0 && accountAvailableOf(tx.accountId, s) + delta < -OVERDRAW_EPS) return false
      setState((s2) => ({
        ...s2,
        transactions: [
          ...s2.transactions,
          {
            id: generateId(),
            type: tx.type,
            accountId: tx.accountId,
            categoryId: tx.categoryId,
            amount: tx.amount,
            commission: tx.commission || undefined,
            commissionType: tx.commission ? tx.commissionType : undefined,
            note: tx.note?.trim() || undefined,
            date: tx.date,
            createdAt: new Date().toISOString(),
          },
        ],
      }))
      return true
    },
    [accountAvailableOf]
  )

  const updateTransaction = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          Transaction,
          'type' | 'accountId' | 'categoryId' | 'amount' | 'commission' | 'commissionType' | 'note' | 'date'
        >
      >,
      opts?: TransactionChangeOptions
    ): MutationResult => {
      const s = stateRef.current
      const old = s.transactions.find((t) => t.id === id)
      if (!old) return { ok: false, reason: 'missing' }
      const next: Transaction = { ...old, ...patch }

      // Si este gasto es la compra de un producto, su dinero (tipo, cuenta, monto y
      // comisión) no se toca aquí: el costo del producto y la tasa guardada en la compra
      // quedarían desfasados. Para cambiarlo se deshace la compra y se confirma de nuevo.
      // Categoría y fecha sí se pueden cambiar; se reflejan en el producto más abajo.
      // Va antes de validar los datos: es la razón real del rechazo si cambian el tipo.
      const linked = linkedShoppingItem(s, id)
      if (linked) {
        const commissionOf = (t: Transaction) =>
          t.commission ? `${t.commission}|${t.commissionType ?? 'percent'}` : ''
        if (
          next.type !== old.type ||
          next.accountId !== old.accountId ||
          parseAmount(next.amount) !== parseAmount(old.amount) ||
          commissionOf(next) !== commissionOf(old)
        ) {
          return { ok: false, reason: 'locked' }
        }
      }

      // El ingreso de un retiro se edita desde el retiro; del gasto de un plan completado
      // solo cambian la fecha y la nota: el resto rompería el deshacer.
      if (old.goalMovementId) return { ok: false, reason: 'locked' }
      if (
        old.completedGoalId &&
        (next.type !== old.type ||
          next.accountId !== old.accountId ||
          next.categoryId !== old.categoryId ||
          parseAmount(next.amount) !== parseAmount(old.amount) ||
          !!next.commission !== !!old.commission)
      ) {
        return { ok: false, reason: 'locked' }
      }

      // Datos que cuadran: monto positivo, cuenta existente y categoría del mismo tipo.
      const category = s.categories.find((c) => c.id === next.categoryId)
      if (
        parseAmount(next.amount) <= 0 ||
        !s.accounts.some((a) => a.id === next.accountId) ||
        !category ||
        category.kind !== next.type
      ) {
        return { ok: false, reason: 'invalid' }
      }

      const nextState: WalletState = {
        ...s,
        transactions: s.transactions.map((t) => (t.id === id ? next : t)),
      }
      const affected = new Set<string>([old.accountId, next.accountId])
      for (const accId of affected) {
        const after = accountAvailableOf(accId, nextState)
        const before = accountAvailableOf(accId, s)
        if (after < -OVERDRAW_EPS && after < before - OVERDRAW_EPS) {
          return { ok: false, reason: 'overdraw' }
        }
      }

      const corrections =
        opts && opts.addExtra ? planTransactionChange(s, id, patch, opts.rates).corrections : []
      setState((s2) => ({
        ...s2,
        transactions: s2.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        budgets: applyCorrections(s2.budgets, corrections),
        // Un producto comprado siempre lleva la categoría y la fecha de su gasto.
        shoppingItems: linked
          ? s2.shoppingItems.map((it) =>
              it.id === linked.id && it.purchase
                ? {
                    ...it,
                    categoryId: next.categoryId,
                    purchase: { ...it.purchase, date: next.date },
                  }
                : it
            )
          : s2.shoppingItems,
      }))
      return { ok: true }
    },
    [accountAvailableOf]
  )

  /**
   * Elimina un movimiento. El saldo de la cuenta se calcula a partir de los movimientos,
   * así que el dinero vuelve solo (un gasto suma, un ingreso resta). Si el gasto era la
   * compra de un producto, el producto vuelve a pendiente en el mismo `setState`.
   * Se rechaza si dejaría una cuenta en negativo (p. ej. un ingreso que ya se gastó).
   */
  const removeTransaction = useCallback(
    (id: string, opts?: TransactionChangeOptions): MutationResult => {
      const s = stateRef.current
      const tx = s.transactions.find((t) => t.id === id)
      if (!tx) return { ok: false, reason: 'missing' }

      // El ingreso que dejó un retiro se deshace con todo el retiro.
      if (tx.goalMovementId) {
        const movementId = tx.goalMovementId
        if (overdraws(s, withoutGoalMovement(s, movementId), goalMovementAccounts(s, movementId))) {
          return { ok: false, reason: 'overdraw' }
        }
        setState((s2) => withoutGoalMovement(s2, movementId))
        return { ok: true }
      }

      // El gasto de un plan completado deshace el completado: el plan vuelve con sus
      // aportes y el dinero queda otra vez apartado en las mismas cuentas.
      if (tx.completedGoalId) {
        const goalId = tx.completedGoalId
        setState((s2) => ({
          ...s2,
          transactions: s2.transactions.filter((t) => t.completedGoalId !== goalId),
          goals: s2.goals.map((g) => (g.id === goalId ? { ...g, completedAt: undefined } : g)),
        }))
        return { ok: true }
      }

      const nextState: WalletState = {
        ...s,
        transactions: s.transactions.filter((t) => t.id !== id),
      }
      const after = accountAvailableOf(tx.accountId, nextState)
      const before = accountAvailableOf(tx.accountId, s)
      if (after < -OVERDRAW_EPS && after < before - OVERDRAW_EPS) {
        return { ok: false, reason: 'overdraw' }
      }

      const corrections =
        opts && opts.addExtra ? planTransactionChange(s, id, null, opts.rates).corrections : []
      setState((s2) => ({
        ...s2,
        transactions: s2.transactions.filter((t) => t.id !== id),
        budgets: applyCorrections(s2.budgets, corrections),
        shoppingItems: s2.shoppingItems.map((it) =>
          it.purchase?.transactionId === id ? { ...it, purchased: false, purchase: undefined } : it
        ),
      }))
      return { ok: true }
    },
    [accountAvailableOf]
  )

  /** Qué implicaría cambiar o eliminar un movimiento, sin tocar nada (para confirmar antes). */
  const previewTransactionChange = useCallback(
    (id: string, patch: Partial<Transaction> | null, rates: Rates) => ({
      ...planTransactionChange(stateRef.current, id, patch, rates),
      linkedItem: linkedShoppingItem(stateRef.current, id),
    }),
    []
  )

  /* ── Traspasos ── */
  const addTransfer = useCallback(
    (params: {
      fromAccountId: string
      toAccountId: string
      fromAmount: string
      /** Monto que llega a la cuenta destino (editable, contempla comisiones). */
      toAmount: string
      rateSource: TransferRateSource
      rateValue: number
      /** Comisión (costo) que paga la cuenta origen, sobre `fromAmount`. */
      commission?: string
      commissionType?: CommissionType
      note?: string
      date: string
    }): boolean => {
      const {
        fromAccountId,
        toAccountId,
        fromAmount,
        toAmount,
        rateSource,
        rateValue,
        commission,
        commissionType,
        note,
        date,
      } = params
      if (fromAccountId === toAccountId) return false
      const amount = parseAmount(fromAmount)
      const received = parseAmount(toAmount)
      if (amount <= 0 || received <= 0) return false
      const s0 = stateRef.current
      if (!s0.accounts.some((a) => a.id === fromAccountId) || !s0.accounts.some((a) => a.id === toAccountId))
        return false
      const debit = amount + resolveCommission(amount, commission, commissionType)
      if (accountAvailableOf(fromAccountId, s0) - debit < -OVERDRAW_EPS) return false
      setState((s) => {
        const from = s.accounts.find((a) => a.id === fromAccountId)
        const to = s.accounts.find((a) => a.id === toAccountId)
        if (!from || !to) return s
        const sameCurrency = from.currency === to.currency
        const transfer: Transfer = {
          id: generateId(),
          fromAccountId,
          toAccountId,
          fromAmount,
          toAmount,
          // La tasa se guarda solo como referencia cuando las monedas difieren.
          rate: sameCurrency ? undefined : { source: rateSource, value: String(rateValue) },
          commission: commission || undefined,
          commissionType: commission ? commissionType : undefined,
          note: note?.trim() || undefined,
          date,
          createdAt: new Date().toISOString(),
        }
        return { ...s, transfers: [...s.transfers, transfer] }
      })
      return true
    },
    [accountAvailableOf]
  )

  /**
   * Elimina un traspaso: el origen recupera lo que salió y el destino pierde lo que
   * recibió. Se rechaza si el destino quedaría en negativo (p. ej. ya gastó ese dinero).
   */
  const removeTransfer = useCallback(
    (id: string): MutationResult => {
      const s = stateRef.current
      const tr = s.transfers.find((t) => t.id === id)
      if (!tr) return { ok: false, reason: 'missing' }
      const nextState: WalletState = { ...s, transfers: s.transfers.filter((t) => t.id !== id) }
      for (const accId of [tr.fromAccountId, tr.toAccountId]) {
        const after = accountAvailableOf(accId, nextState)
        const before = accountAvailableOf(accId, s)
        if (after < -OVERDRAW_EPS && after < before - OVERDRAW_EPS) {
          return { ok: false, reason: 'overdraw' }
        }
      }
      setState((s2) => ({ ...s2, transfers: s2.transfers.filter((t) => t.id !== id) }))
      return { ok: true }
    },
    [accountAvailableOf]
  )

  /* ── Categorías ── */
  const addCategory = useCallback(
    (name: string, kind: TransactionType, icon: string, color?: string) => {
      const trimmed = name.trim()
      if (!trimmed) return
      setState((s) => ({
        ...s,
        categories: [...s.categories, { id: generateId(), name: trimmed, kind, icon, color }],
      }))
    },
    []
  )

  const updateCategory = useCallback(
    (id: string, patch: Partial<Pick<Category, 'name' | 'icon' | 'color'>>) => {
      if (isSystemCategory(id)) return
      setState((s) => ({
        ...s,
        categories: s.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }))
    },
    []
  )

  /**
   * Elimina una categoría (incluidas las por defecto) junto con sus transacciones y
   * presupuestos asociados. Protección: nunca borra la última categoría que quede.
   */
  const removeCategory = useCallback((id: string) => {
    if (isSystemCategory(id)) return
    setState((s) => {
      if (s.categories.length <= 1) return s
      const cat = s.categories.find((c) => c.id === id)
      if (!cat) return s
      // Los gastos de esta categoría desaparecen, así que los productos que se
      // pagaron con ellos vuelven a pendientes: su compra ya no existe.
      const dropped = new Set(
        s.transactions.filter((t) => t.categoryId === id).map((t) => t.id)
      )
      return {
        ...s,
        categories: s.categories.filter((c) => c.id !== id),
        deletedDefaultCategories: tombstoneDefault(s.deletedDefaultCategories, id),
        transactions: s.transactions.filter((t) => t.categoryId !== id),
        budgets: s.budgets.filter((b) => b.categoryId !== id),
        shoppingItems: s.shoppingItems.map((it) => {
          const lostPurchase = !!it.purchase && dropped.has(it.purchase.transactionId)
          if (!lostPurchase && it.categoryId !== id) return it
          return {
            ...it,
            ...(it.categoryId === id && { categoryId: undefined }),
            ...(lostPurchase && { purchased: false, purchase: undefined }),
          }
        }),
      }
    })
  }, [])

  /**
   * Reasigna las transacciones de `fromId` a `toId`, fusiona sus presupuestos por mes y
   * elimina la categoría origen. `budgetStrategy` decide qué hacer cuando ambos tienen
   * presupuesto en el mismo mes: 'merge' suma límite y carryover; 'overwrite' reemplaza el
   * del destino por el del origen. Protección: no actúa si dejaría 0 categorías.
   */
  const reassignCategory = useCallback(
    (fromId: string, toId: string, budgetStrategy: 'overwrite' | 'merge') => {
      if (isSystemCategory(fromId)) return
      setState((s) => {
        if (fromId === toId || s.categories.length <= 1) return s
        if (!s.categories.some((c) => c.id === toId)) return s
        const transactions = s.transactions.map((t) =>
          t.categoryId === fromId ? { ...t, categoryId: toId } : t
        )
        const budgets = [...s.budgets]
        const fromBudgets = budgets.filter((b) => b.categoryId === fromId)
        for (const fb of fromBudgets) {
          const idx = budgets.findIndex(
            (b) => b.templateId === fb.templateId && b.categoryId === toId && b.month === fb.month
          )
          if (idx >= 0) {
            const ex = budgets[idx]
            if (budgetStrategy === 'merge') {
              budgets[idx] = {
                ...ex,
                limit: String(parseAmount(ex.limit) + parseAmount(fb.limit)),
                carryover: String(parseSigned(ex.carryover) + parseSigned(fb.carryover)),
                carriedDeficit: sumDeficits(ex.carriedDeficit, fb.carriedDeficit),
              }
            } else {
              budgets[idx] = {
                ...ex,
                limit: fb.limit,
                currency: fb.currency,
                carryover: fb.carryover,
                carriedDeficit: fb.carriedDeficit,
              }
            }
          } else {
            budgets.push({ ...fb, id: generateId(), categoryId: toId })
          }
        }
        return {
          ...s,
          transactions,
          budgets: budgets.filter((b) => b.categoryId !== fromId),
          categories: s.categories.filter((c) => c.id !== fromId),
          deletedDefaultCategories: tombstoneDefault(s.deletedDefaultCategories, fromId),
          shoppingItems: s.shoppingItems.map((it) =>
            it.categoryId === fromId ? { ...it, categoryId: toId } : it
          ),
        }
      })
    },
    []
  )

  /* ── Presupuestos (upsert por plantilla + categoría + mes) ── */
  const setBudget = useCallback(
    (
      categoryId: string,
      month: string,
      limit: string,
      currency: CurrencyId,
      carryover?: string,
      templateId?: string
    ) => {
      if (!admitsBudget(categoryId)) return
      setState((s) => {
        const tid = templateId ?? s.activeBudgetTemplateId
        const existing = s.budgets.find(
          (b) => b.templateId === tid && b.categoryId === categoryId && b.month === month
        )
        if (existing) {
          return {
            ...s,
            budgets: s.budgets.map((b) =>
              b.id === existing.id
                ? { ...b, limit, currency, ...(carryover !== undefined && { carryover }) }
                : b
            ),
          }
        }
        return {
          ...s,
          budgets: [
            ...s.budgets,
            { id: generateId(), templateId: tid, categoryId, month, limit, currency, carryover },
          ],
        }
      })
    },
    []
  )

  const removeBudget = useCallback((id: string) => {
    setState((s) => ({ ...s, budgets: s.budgets.filter((b) => b.id !== id) }))
  }, [])

  /**
   * Concluye `fromMonth` aplicando el Reparto del cierre de una sola vez: el estimado
   * de cada presupuesto pasa a `toMonth` y cada Tramo suma su parte al arrastre de una
   * categoría, aporta a un Plan de ahorro desde una cuenta o se descarta. Los tramos hacia
   * otra categoría quedan en el historial como `BudgetTransfer`. El neto que recibe cada
   * categoría va al extra si es positivo, o al Déficit arrastrado si es negativo. Se rechaza
   * si una cuenta no tiene Disponible para lo que aporta.
   */
  const concludeBudgetMonth = useCallback(
    (fromMonth: string, toMonth: string, allocations: readonly MonthCloseAllocation[]): boolean => {
      const s0 = stateRef.current
      const debits = new Map<string, number>()
      for (const { destination: d, amount } of allocations) {
        if (d.kind !== 'goal' || amount <= 0) continue
        const goal = s0.goals.find((g) => g.id === d.goalId)
        const account = s0.accounts.find((a) => a.id === d.accountId)
        if (!account || account.currency !== goal?.currency) return false
        debits.set(account.id, (debits.get(account.id) ?? 0) + amount)
      }
      for (const [accountId, amount] of debits) {
        if (amount - availableIn(s0, accountId) > OVERDRAW_EPS) return false
      }
      setState((s) => {
        const tid = s.activeBudgetTemplateId
        const fromBudgets = s.budgets.filter((b) => b.templateId === tid && b.month === fromMonth)
        if (fromBudgets.length === 0) return s
        const fromByCategory = new Map(fromBudgets.map((b) => [b.categoryId, b]))
        const budgets = [...s.budgets]
        const indexIn = (categoryId: string) =>
          budgets.findIndex((b) => b.templateId === tid && b.categoryId === categoryId && b.month === toMonth)
        const ensureBudget = (categoryId: string, limit: string, currency: CurrencyId) => {
          const idx = indexIn(categoryId)
          if (idx >= 0) return idx
          budgets.push({ id: generateId(), templateId: tid, categoryId, month: toMonth, limit, currency, carryover: '0' })
          return budgets.length - 1
        }
        for (const fb of fromBudgets) ensureBudget(fb.categoryId, fb.limit, fb.currency)

        const date = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' })
        const createdAt = new Date().toISOString()
        const goalContributions: GoalContribution[] = []
        const budgetTransfers: BudgetTransfer[] = []
        const incoming = new Map<number, number>()
        for (const a of allocations) {
          const source = fromByCategory.get(a.fromCategoryId)
          if (!source || a.amount === 0) continue
          const dest = a.destination
          if (dest.kind === 'category') {
            if (!admitsBudget(dest.categoryId)) continue
            const idx = ensureBudget(dest.categoryId, '0', source.currency)
            const target = budgets[idx]
            if (target.currency !== source.currency) continue
            incoming.set(idx, (incoming.get(idx) ?? 0) + a.amount)
            if (dest.categoryId !== a.fromCategoryId) {
              budgetTransfers.push({
                id: generateId(),
                month: toMonth,
                fromTemplateId: tid,
                fromCategoryId: a.fromCategoryId,
                toTemplateId: tid,
                toCategoryId: dest.categoryId,
                extra: String(a.amount),
                spent: '0',
                currency: source.currency,
                date,
                createdAt,
              })
            }
          } else if (dest.kind === 'goal') {
            const goal = s.goals.find((g) => g.id === dest.goalId)
            if (!goal || goal.completedAt || goal.currency !== source.currency || a.amount <= 0) continue
            goalContributions.push({
              id: generateId(),
              goalId: goal.id,
              accountId: dest.accountId,
              amount: String(a.amount),
              note: BUDGET_SURPLUS_NOTE,
              date,
              createdAt,
            })
          }
        }

        // Cada categoría arranca con el neto de todo lo que le llegó (y lo que ya tenía).
        for (const [idx, amount] of incoming) budgets[idx] = addToCarry(budgets[idx], amount)

        const concludedMonths = isMonthConcluded(s.concludedMonths, tid, fromMonth)
          ? s.concludedMonths
          : [...s.concludedMonths, concludedKey(tid, fromMonth)]
        return {
          ...s,
          budgets,
          concludedMonths,
          goalContributions: [...s.goalContributions, ...goalContributions],
          budgetTransfers: [...s.budgetTransfers, ...budgetTransfers],
        }
      })
      return true
    },
    []
  )

  /* ── Plantillas de presupuesto (grupos de presupuestos) ── */
  const addBudgetTemplate = useCallback(
    (input: { name: string; description?: string; icon?: string; color?: string }): string => {
      const id = generateId()
      const trimmed = input.name.trim()
      if (!trimmed) return id
      setState((s) => ({
        ...s,
        budgetTemplates: [
          ...s.budgetTemplates,
          {
            id,
            name: trimmed,
            description: input.description?.trim() || undefined,
            icon: input.icon,
            color: input.color,
            createdAt: new Date().toISOString(),
          },
        ],
      }))
      return id
    },
    []
  )

  const updateBudgetTemplate = useCallback(
    (id: string, patch: Partial<Pick<BudgetTemplate, 'name' | 'description' | 'icon' | 'color'>>) => {
      setState((s) => ({
        ...s,
        budgetTemplates: s.budgetTemplates.map((t) =>
          t.id === id
            ? {
                ...t,
                ...patch,
                ...(patch.name !== undefined && { name: patch.name.trim() }),
                ...(patch.description !== undefined && {
                  description: patch.description.trim() || undefined,
                }),
              }
            : t
        ),
      }))
    },
    []
  )

  /**
   * Elimina una plantilla (nunca la predeterminada) y, en cascada, sus presupuestos.
   * Si era la activa, vuelve a la predeterminada.
   */
  const removeBudgetTemplate = useCallback((id: string) => {
    setState((s) => {
      const tpl = s.budgetTemplates.find((t) => t.id === id)
      if (!tpl || tpl.isDefault) return s
      return {
        ...s,
        budgetTemplates: s.budgetTemplates.filter((t) => t.id !== id),
        budgets: s.budgets.filter((b) => b.templateId !== id),
        concludedMonths: s.concludedMonths.filter((k) => !k.startsWith(`${id}:`)),
        activeBudgetTemplateId:
          s.activeBudgetTemplateId === id ? DEFAULT_BUDGET_TEMPLATE_ID : s.activeBudgetTemplateId,
      }
    })
  }, [])

  /**
   * Activa una plantilla para el mes. El `extra` de cada traspaso se mueve: sale del
   * presupuesto de origen y entra al de destino. El `spent` cuenta como gastado en el
   * destino (vía `BudgetTransfer`) y sustituye al de una activación anterior en el mismo
   * mes. Si la plantilla no tiene presupuestos este mes, arranca con sus últimos estimados.
   */
  const applyBudgetTemplate = useCallback(
    (templateId: string, month: string, transfers: BudgetTransferInput[]) => {
      setState((s) => {
        const fromId = s.activeBudgetTemplateId
        if (templateId === fromId || !s.budgetTemplates.some((t) => t.id === templateId)) return s
        const seeded: Budget[] = s.budgets.some((b) => b.templateId === templateId && b.month === month)
          ? []
          : templateBudgets(s.budgets, templateId, month).map(({ categoryId, limit, currency }) => ({
              id: generateId(),
              templateId,
              categoryId,
              month,
              limit,
              currency,
              carryover: '0',
            }))
        const moved = new Map<string, number>()
        const move = (tid: string, categoryId: string, amount: number) => {
          const key = `${tid}|${categoryId}`
          moved.set(key, (moved.get(key) ?? 0) + amount)
        }
        for (const t of transfers) {
          move(fromId, t.fromCategoryId, -(t.sourceExtra ?? t.extra))
          move(templateId, t.toCategoryId, t.extra)
        }
        const budgets = [...s.budgets, ...seeded].map((b) => {
          const amount = b.month === month ? moved.get(`${b.templateId}|${b.categoryId}`) : undefined
          return amount ? addToCarry(b, amount) : b
        })
        const previous = s.budgetTransfers.flatMap((t) => {
          if (t.toTemplateId !== templateId || t.month !== month || parseAmount(t.spent) === 0) return [t]
          return parseSigned(t.extra) === 0 ? [] : [{ ...t, spent: '0' }]
        })
        const date = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' })
        const createdAt = new Date().toISOString()
        const budgetTransfers = [
          ...previous,
          ...transfers
            .filter((t) => t.extra !== 0 || t.spent !== 0)
            .map((t) => ({
              id: generateId(),
              month,
              fromTemplateId: fromId,
              fromCategoryId: t.fromCategoryId,
              toTemplateId: templateId,
              toCategoryId: t.toCategoryId,
              extra: String(t.extra),
              spent: String(t.spent),
              currency: t.currency,
              date,
              createdAt,
            })),
        ]
        return { ...s, budgets, budgetTransfers, activeBudgetTemplateId: templateId }
      })
    },
    []
  )

  /* ── Metas / Alcancías ── */
  const addGoal = useCallback(
    (
      name: string,
      currency: CurrencyId,
      target?: string,
      icon?: string,
      color?: string,
      description?: string
    ) => {
      const trimmed = name.trim()
      if (!trimmed) return
      setState((s) => ({
        ...s,
        goals: [
          ...s.goals,
          {
            id: generateId(),
            name: trimmed,
            currency,
            target: target || undefined,
            description: description?.trim() || undefined,
            icon,
            color,
            createdAt: new Date().toISOString(),
          },
        ],
      }))
    },
    []
  )

  const updateGoal = useCallback(
    (
      id: string,
      patch: Partial<Pick<Goal, 'name' | 'currency' | 'target' | 'description' | 'icon' | 'color'>>
    ) => {
      setState((s) => ({
        ...s,
        goals: s.goals.map((g) =>
          g.id === id
            ? { ...g, ...patch, currency: isGoalCurrencyLocked(s, id) ? g.currency : (patch.currency ?? g.currency) }
            : g
        ),
      }))
    },
    []
  )

  /**
   * Elimina la meta y, en cascada, sus aportes/retiros (devuelve el efecto sobre cuentas).
   * De un movimiento entre planes, el otro plan conserva su parte como aportes o retiros
   * sueltos, uno por cuenta.
   */
  const removeGoal = useCallback((id: string) => {
    setState((s) => {
      const removed = new Set(s.goalContributions.filter((c) => c.goalId === id).map(movementIdOf))
      return {
        ...s,
        goals: s.goals.filter((g) => g.id !== id),
        goalContributions: s.goalContributions
          .filter((c) => c.goalId !== id)
          .map((c) => (removed.has(movementIdOf(c)) ? { ...c, movementId: undefined } : c)),
      }
    })
  }, [])

  /**
   * Mueve dinero entre una cuenta y un plan de ahorro de su misma moneda.
   * `direction` 'in' = aporta (sale de la cuenta), 'out' = retira (vuelve a la cuenta).
   * El monto se guarda con signo (aporte positivo, retiro negativo).
   *
   * Un retiro solo saca lo que esa cuenta aportó al plan.
   *
   * `direction` 'transfer' = pasa de un plan a otro de su misma moneda, sin tocar cuentas.
   */
  const moveToGoal = useCallback((params: GoalMoveParams): boolean => {
    const plan = planGoalMove(stateRef.current, params, generateId())
    if (!plan) return false
    setState((s) => ({
      ...s,
      goalContributions: [...s.goalContributions, ...plan],
    }))
    return true
  }, [])

  /**
   * Cambia un aporte o retiro (cuenta, plan, monto, fecha o nota): se valida como si el
   * original no existiera y se reemplaza por el nuevo, que conserva su identificador.
   */
  const updateGoalMovement = useCallback(
    (movementId: string, params: GoalMoveParams): MutationResult => {
      const s = stateRef.current
      if (!s.goalContributions.some((c) => movementIdOf(c) === movementId)) {
        return { ok: false, reason: 'missing' }
      }
      if (isLockedPlanTransfer(s, movementId)) return { ok: false, reason: 'completedPlan' }
      const base = withoutGoalMovement(s, movementId)
      const plan = planGoalMove(base, params, movementId)
      if (!plan) {
        return { ok: false, reason: params.direction === 'transfer' ? 'planOverdraw' : 'overdraw' }
      }
      const next = {
        ...base,
        goalContributions: [...base.goalContributions, ...plan],
      }
      const accountIds = goalMovementAccounts(s, movementId)
      if (params.direction !== 'transfer') accountIds.push(params.accountId)
      if (overdraws(s, next, accountIds)) return { ok: false, reason: 'overdraw' }
      if (overdrawsPlan(s, next)) return { ok: false, reason: 'planOverdraw' }
      setState((s2) => {
        const b = withoutGoalMovement(s2, movementId)
        return {
          ...b,
          goalContributions: [...b.goalContributions, ...plan],
        }
      })
      return { ok: true }
    },
    []
  )

  /**
   * Deshace un aporte o retiro: sus partes y el ingreso que dejó. Se rechaza si deja una
   * cuenta en negativo (p. ej. el dinero de un retiro ya se gastó) o un plan (p. ej. lo
   * aportado ya se movió a otro).
   */
  const removeGoalMovement = useCallback((movementId: string): MutationResult => {
    const s = stateRef.current
    if (!s.goalContributions.some((c) => movementIdOf(c) === movementId)) {
      return { ok: false, reason: 'missing' }
    }
    if (isLockedPlanTransfer(s, movementId)) return { ok: false, reason: 'completedPlan' }
    const next = withoutGoalMovement(s, movementId)
    if (overdraws(s, next, goalMovementAccounts(s, movementId))) {
      return { ok: false, reason: 'overdraw' }
    }
    if (overdrawsPlan(s, next)) return { ok: false, reason: 'planOverdraw' }
    setState((s2) => withoutGoalMovement(s2, movementId))
    return { ok: true }
  }, [])

  /**
   * Completa un plan: lo ahorrado se gasta. Deja un gasto en «Planes de ahorro» por cada
   * cuenta que aportó y el plan deja de mostrarse. Eliminar cualquiera de esos gastos lo
   * deshace. Con Dinero sin cuenta se rechaza: el gasto no sumaría lo ahorrado.
   */
  const completeGoal = useCallback((goalId: string, date: string): boolean => {
    const s0 = stateRef.current
    const goal = s0.goals.find((g) => g.id === goalId)
    if (!goal || goal.completedAt || computeLooseMoney(s0.goalContributions, goalId) > 0) return false
    setState((s) => {
      const byAccount = new Map<string, number>()
      for (const c of s.goalContributions) {
        if (c.goalId !== goalId || !c.accountId) continue
        byAccount.set(c.accountId, (byAccount.get(c.accountId) ?? 0) + parseSigned(c.amount))
      }
      const createdAt = new Date().toISOString()
      const expenses: Transaction[] = [...byAccount]
        .filter(([, amount]) => amount > OVERDRAW_EPS)
        .map(([accountId, amount]) => ({
          id: generateId(),
          type: 'expense',
          accountId,
          categoryId: GOALS_CATEGORY_ID,
          amount: String(Math.round(amount * 100) / 100),
          note: `Plan «${goal.name}» completado`,
          date,
          createdAt,
          completedGoalId: goalId,
        }))
      return {
        ...s,
        goals: s.goals.map((g) => (g.id === goalId ? { ...g, completedAt: createdAt } : g)),
        transactions: [...s.transactions, ...expenses],
      }
    })
    return true
  }, [])

  /** Asigna a una cuenta el Dinero sin cuenta de un plan; baja su Disponible. */
  const assignLooseMoney = useCallback((goalId: string, accountId: string, amount: string): boolean => {
    const s0 = stateRef.current
    const goal = s0.goals.find((g) => g.id === goalId)
    const account = s0.accounts.find((a) => a.id === accountId)
    const value = parseAmount(amount)
    if (!goal || goal.completedAt || account?.currency !== goal.currency || value <= 0) return false
    const limit = Math.min(computeLooseMoney(s0.goalContributions, goalId), availableIn(s0, accountId))
    if (value - limit > OVERDRAW_EPS) return false
    setState((s) => ({
      ...s,
      goalContributions: resolveLooseMoney(s.goalContributions, goalId, accountId, value, generateId),
    }))
    return true
  }, [])

  /** Quita de un plan su Dinero sin cuenta; no toca ninguna cuenta. */
  const discardLooseMoney = useCallback((goalId: string) => {
    setState((s) => ({
      ...s,
      goalContributions: resolveLooseMoney(
        s.goalContributions,
        goalId,
        null,
        computeLooseMoney(s.goalContributions, goalId),
        generateId
      ),
    }))
  }, [])

  /* ── Listas de compras ── */
  const addShoppingList = useCallback((name: string, icon?: string, color?: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    setState((s) => ({
      ...s,
      shoppingLists: [
        ...s.shoppingLists,
        { id: generateId(), name: trimmed, icon, color, createdAt: new Date().toISOString() },
      ],
    }))
  }, [])

  const updateShoppingList = useCallback(
    (id: string, patch: Partial<Pick<ShoppingList, 'name' | 'icon' | 'color' | 'totalCurrencyOverride'>>) => {
      setState((s) => ({
        ...s,
        shoppingLists: s.shoppingLists.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      }))
    },
    []
  )

  const removeShoppingList = useCallback((id: string) => {
    setState((s) => {
      const items = s.shoppingItems.filter((it) => it.listId === id)
      const txIds = new Set(
        items.map((it) => it.purchase?.transactionId).filter((t): t is string => !!t)
      )
      return {
        ...s,
        shoppingLists: s.shoppingLists.filter((l) => l.id !== id),
        shoppingItems: s.shoppingItems.filter((it) => it.listId !== id),
        transactions: s.transactions.filter((t) => !txIds.has(t.id)),
      }
    })
  }, [])

  const addShoppingItem = useCallback(
    (item: {
      listId: string
      title: string
      description?: string
      price: string
      currency: CurrencyId
      priority: number
      categoryId?: string
    }) => {
      const trimmed = item.title.trim()
      if (!trimmed || !item.listId) return
      setState((s) => {
        if (!s.shoppingLists.some((l) => l.id === item.listId)) return s
        return {
          ...s,
          shoppingItems: [
            ...s.shoppingItems,
            {
              id: generateId(),
              listId: item.listId,
              title: trimmed,
              description: item.description?.trim() || undefined,
              price: item.price || '0',
              currency: item.currency,
              priority: item.priority,
              categoryId: item.categoryId,
              purchased: false,
              createdAt: new Date().toISOString(),
            },
          ],
        }
      })
    },
    []
  )

  const updateShoppingItem = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          ShoppingListItem,
          'listId' | 'title' | 'description' | 'price' | 'currency' | 'priority' | 'categoryId'
        >
      >
    ) => {
      setState((s) => {
        const item = s.shoppingItems.find((it) => it.id === id)
        if (!item) return s
        // Cambiar la categoría de un producto ya comprado mueve su gasto de
        // presupuesto. Se hace en este mismo `setState` para que producto y gasto
        // nunca queden desparejados. Monto, cuenta y fecha no se tocan: el saldo
        // de la cuenta no se mueve, y el presupuesto que cambia es el del mes de
        // la compra, nunca el actual.
        const movesCategory =
          'categoryId' in patch && patch.categoryId !== item.categoryId && item.purchased
        const category = movesCategory
          ? resolveExpenseCategory(s.categories, patch.categoryId)
          : undefined
        if (movesCategory && !category) return s
        const txId = item.purchase?.transactionId
        return {
          ...s,
          transactions:
            category && txId
              ? s.transactions.map((t) => (t.id === txId ? { ...t, categoryId: category.id } : t))
              : s.transactions,
          shoppingItems: s.shoppingItems.map((it) =>
            it.id === id
              ? {
                  ...it,
                  ...patch,
                  ...(category && { categoryId: category.id }),
                  ...(patch.title !== undefined && { title: patch.title.trim() }),
                  ...(patch.description !== undefined && {
                    description: patch.description.trim() || undefined,
                  }),
                }
              : it
          ),
        }
      })
    },
    []
  )

  const removeShoppingItem = useCallback((id: string) => {
    setState((s) => {
      const item = s.shoppingItems.find((it) => it.id === id)
      const txId = item?.purchase?.transactionId
      return {
        ...s,
        shoppingItems: s.shoppingItems.filter((it) => it.id !== id),
        transactions: txId ? s.transactions.filter((t) => t.id !== txId) : s.transactions,
      }
    })
  }, [])

  const confirmPurchase = useCallback(
    (params: {
      itemId: string
      accountId: string
      cost: string
      rateSource: TransferRateSource
      rateValue: number
      date: string
      /** Categoría del gasto. Si no viene, se usa la del producto. */
      categoryId?: string
    }): boolean => {
      const { itemId, accountId, cost, rateSource, rateValue, date, categoryId } = params
      const costNum = parseAmount(cost)
      if (costNum <= 0) return false
      const s0 = stateRef.current
      const item0 = s0.shoppingItems.find((it) => it.id === itemId)
      const account0 = s0.accounts.find((a) => a.id === accountId)
      if (!item0 || !account0) return false
      const debited0 =
        item0.currency === account0.currency
          ? costNum
          : convertTransferAmount(costNum, item0.currency, account0.currency, rateValue)
      if (debited0 <= 0) return false
      if (accountAvailableOf(accountId, s0) - debited0 < -OVERDRAW_EPS) return false
      setState((s) => {
        const item = s.shoppingItems.find((it) => it.id === itemId)
        const account = s.accounts.find((a) => a.id === accountId)
        if (!item || !account) return s
        const sameCurrency = item.currency === account.currency
        const debited = sameCurrency
          ? costNum
          : convertTransferAmount(costNum, item.currency, account.currency, rateValue)
        if (debited <= 0) return s
        const category = resolveExpenseCategory(s.categories, categoryId ?? item.categoryId)
        if (!category) return s
        const txId = generateId()
        const transaction: Transaction = {
          id: txId,
          type: 'expense',
          accountId,
          categoryId: category.id,
          amount: String(debited),
          note: item.title,
          date,
          createdAt: new Date().toISOString(),
        }
        return {
          ...s,
          transactions: [...s.transactions, transaction],
          shoppingItems: s.shoppingItems.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  // Un producto comprado siempre lleva la categoría de su gasto.
                  categoryId: category.id,
                  purchased: true,
                  purchase: {
                    accountId,
                    cost,
                    rate: sameCurrency ? undefined : { source: rateSource, value: String(rateValue) },
                    transactionId: txId,
                    date,
                  },
                }
              : it
          ),
        }
      })
      return true
    },
    [accountAvailableOf]
  )

  /** Qué implicaría deshacer una compra, sin tocar nada (para el modal de confirmación). */
  const previewUndoPurchase = useCallback(
    (itemId: string, rates: Rates): UndoPurchasePlan =>
      planUndoPurchase(stateRef.current, itemId, rates),
    []
  )

  /**
   * Deshace una compra: borra su gasto y devuelve el producto a pendiente. Cuando el
   * mes ya estaba concluido (ver `planUndoPurchase`), `addExtra` decide si el monto
   * liberado vuelve como extra al presupuesto de este mes o se descarta.
   */
  const undoPurchase = useCallback(
    (itemId: string, rates: Rates, addExtra = true): UndoPurchaseResult => {
      const plan = planUndoPurchase(stateRef.current, itemId, rates)
      if (plan.kind === 'none') return plan
      const extra = plan.kind === 'carryover' && addExtra ? plan : null

      setState((s) => {
        const item = s.shoppingItems.find((it) => it.id === itemId)
        if (!item || !item.purchased) return s
        const txId = item.purchase?.transactionId
        return {
          ...s,
          transactions: txId ? s.transactions.filter((t) => t.id !== txId) : s.transactions,
          budgets: extra
            ? s.budgets.map((b) =>
                b.id === extra.budgetId
                  ? { ...b, carryover: String(parseSigned(b.carryover) + extra.amount) }
                  : b
              )
            : s.budgets,
          shoppingItems: s.shoppingItems.map((it) =>
            it.id === itemId ? { ...it, purchased: false, purchase: undefined } : it
          ),
        }
      })

      if (plan.kind !== 'carryover') return plan
      return {
        kind: addExtra ? 'carryover' : 'discarded',
        amount: plan.amount,
        currency: plan.currency,
      }
    },
    []
  )

  /* ── Preferencias ── */
  const setDisplayCurrency = useCallback((displayCurrency: CurrencyId) =>
    setState((s) => ({ ...s, displayCurrency })), [])

  const setNetWorthCurrency = useCallback((netWorthCurrencyOverride: CurrencyId | undefined) =>
    setState((s) => ({ ...s, netWorthCurrencyOverride })), [])

  const setStatsRateSource = useCallback((statsRateSource: RateId) =>
    setState((s) => ({ ...s, statsRateSource })), [])

  const setTimeRange = useCallback((timeRange: TimeRange) =>
    setState((s) => ({ ...s, timeRange })), [])

  const clearAll = useCallback(() => setState({ ...DEFAULT_STATE }), [])

  /**
   * Restablece la billetera en la nube y re-hidrata desde el servidor.
   * - 'money': vacía saldos, presupuestos, metas y movimientos (conserva los elementos).
   * - 'all': borra todo, dejando al usuario como recién registrado.
   * Devuelve true si tuvo éxito. Al re-hidratar, ajusta `state` y la base de sync a la
   * verdad del servidor para que ningún delta posterior re-suba lo eliminado.
   */
  const resetWallet = useCallback(
    async (mode: 'money' | 'all'): Promise<boolean> => {
      try {
        const res = await fetch('/api/wallet/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        })
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error || 'reset failed')
        }
        await hydrate()
        setSyncError(false)
        setSyncedVersion((v) => v + 1)
        return true
      } catch (e) {
        console.error('[wallet reset]', e)
        const msg = e instanceof Error ? e.message : ''
        notify.error(
          'No se pudo restablecer la billetera',
          msg && msg !== 'reset failed' ? msg : 'Intenta de nuevo.'
        )
        return false
      }
    },
    [hydrate]
  )

  /* ── Derivados sin tasas ── */
  const accountFunds = useMemo<AccountFunds[]>(
    () =>
      computeAccountFunds({
        accounts: state.accounts,
        transactions: state.transactions,
        transfers: state.transfers,
        goalContributions: state.goalContributions,
        goals: state.goals,
      }),
    [state.accounts, state.transactions, state.transfers, state.goalContributions, state.goals]
  )

  const goalBalances = useMemo<GoalBalance[]>(() => {
    return state.goals.map((goal) => ({
      goalId: goal.id,
      currency: goal.currency,
      balance: goalSavedOf(goal.id, state.goalContributions),
    }))
  }, [state.goals, state.goalContributions])

  const totalsByCurrency = useMemo<Record<CurrencyId, number>>(
    () => computeTotalsByCurrency(accountFunds),
    [accountFunds]
  )

  /**
   * Patrimonio neto convertido a `currency`: suma de TODAS las cuentas normalizadas
   * a esa moneda con las tasas actuales. `ratesAvailable` es false si falta alguna
   * tasa necesaria para convertir.
   */
  const netWorthIn = useCallback(
    (currency: CurrencyId, rates: Rates): { value: number; ratesAvailable: boolean } => {
      const usedCurrencies = new Set<CurrencyId>([currency])
      for (const b of accountFunds) usedCurrencies.add(b.currency)
      const ratesAvailable = [...usedCurrencies].every(
        (c) => bsPerUnit(c, rates, state.statsRateSource) > 0
      )
      let value = 0
      for (const b of accountFunds) {
        value += normalize(b.balance, b.currency, currency, rates, state.statsRateSource)
      }
      return { value, ratesAvailable }
    },
    [accountFunds, state.statsRateSource]
  )

  const filteredTransactions = useMemo(
    () => filterByRange(state.transactions, state.timeRange),
    [state.transactions, state.timeRange]
  )

  const hasData = state.accounts.length > 0

  /* ── Estado de presupuestos de un mes (requiere tasas) ── */
  const budgetStatusForMonth = useCallback(
    (rates: Rates, month: string): BudgetStatusRow[] =>
      budgetStatusForMonthCore(
        {
          accounts: state.accounts,
          categories: state.categories,
          budgets: state.budgets.filter((b) => b.templateId === state.activeBudgetTemplateId),
          transactions: state.transactions,
          budgetTransfers: state.budgetTransfers,
        },
        rates,
        state.statsRateSource,
        month
      ),
    [state]
  )

  /* ── Estadísticas (requieren tasas en vivo) ── */
  const computeStats = useCallback(
    (rates: Rates): StatsBundle =>
      computeStatsCore(
        {
          accounts: state.accounts,
          transactions: state.transactions,
          transfers: state.transfers,
          categories: state.categories,
          budgets: state.budgets.filter((b) => b.templateId === state.activeBudgetTemplateId),
          budgetTransfers: state.budgetTransfers,
        },
        rates,
        {
          displayCurrency: state.displayCurrency,
          statsRateSource: state.statsRateSource,
          timeRange: state.timeRange,
        }
      ),
    [state]
  )

  return {
    state,
    isMounted,
    loadError,
    syncError,
    syncedVersion,
    hasData,
    accountFunds,
    goalBalances,
    totalsByCurrency,
    netWorthIn,
    filteredTransactions,
    computeStats,
    budgetStatusForMonth,
    // Cuentas
    addAccount,
    updateAccount,
    setAccountBalance,
    removeAccount,
    // Transacciones
    addTransaction,
    updateTransaction,
    removeTransaction,
    previewTransactionChange,
    // Traspasos
    addTransfer,
    removeTransfer,
    // Categorías
    addCategory,
    updateCategory,
    removeCategory,
    reassignCategory,
    // Presupuestos
    setBudget,
    removeBudget,
    concludeBudgetMonth,
    // Plantillas de presupuesto
    addBudgetTemplate,
    updateBudgetTemplate,
    removeBudgetTemplate,
    applyBudgetTemplate,
    // Metas
    addGoal,
    updateGoal,
    removeGoal,
    moveToGoal,
    updateGoalMovement,
    removeGoalMovement,
    completeGoal,
    assignLooseMoney,
    discardLooseMoney,
    // Listas de compras
    addShoppingList,
    updateShoppingList,
    removeShoppingList,
    addShoppingItem,
    updateShoppingItem,
    removeShoppingItem,
    confirmPurchase,
    undoPurchase,
    previewUndoPurchase,
    // Preferencias
    setDisplayCurrency,
    setNetWorthCurrency,
    setStatsRateSource,
    setTimeRange,
    clearAll,
    resetWallet,
  }
}
