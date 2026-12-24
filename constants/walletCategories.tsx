import { ComponentProps, ComponentType } from 'react'
import {
  ForkKnifeIcon,
  CarIcon,
  BoltIcon,
  HeartIcon,
  BriefcaseIcon,
  GiftIcon,
  DotsIcon,
  ShoppingCartIcon,
  HomeIcon,
  CoinIcon,
  WalletIcon,
  LandmarkIcon,
  DollarIcon,
  EuroIcon,
  BinanceIcon,
  TargetIcon,
  ChartPieIcon,
  TrendingUpIcon,
  ShieldCheckIcon,
  ClockIcon,
  BroomIcon,
  PlantIcon,
  PhoneIcon,
  BarbellIcon,
  ShirtIcon,
  SchoolIcon,
  PawIcon,
  PiggyBankIcon,
  StethoscopeIcon,
  ToothIcon,
  AppleIcon,
  BitcoinIcon,
  DesktopIcon,
  PlaneIcon,
  CreditCardIcon,
  BanknoteIcon,
  StoreIcon,
  WorldIcon,
  GamepadIcon,
} from '@/components/icons'
import type { Category, TransactionType } from '@/hooks/useWallet'

type SvgIcon = ComponentType<ComponentProps<'svg'>>

/**
 * Mapa de claves de icono → componente SVG aislado (regla del proyecto: nada de
 * <svg> inline). Las categorías guardan solo la clave string; la UI resuelve el
 * componente a través de este mapa.
 */
export const CATEGORY_ICON_MAP: Record<string, SvgIcon> = {
  food: ForkKnifeIcon,
  transport: CarIcon,
  services: BoltIcon,
  health: HeartIcon,
  shopping: ShoppingCartIcon,
  home: HomeIcon,
  salary: BriefcaseIcon,
  remittance: GiftIcon,
  coin: CoinIcon,
  savings: TargetIcon,
  investment: ChartPieIcon,
  growth: TrendingUpIcon,
  insurance: ShieldCheckIcon,
  subscription: ClockIcon,
  other: DotsIcon,
  cleaning: BroomIcon,
  plant: PlantIcon,
  phone: PhoneIcon,
  gym: BarbellIcon,
  clothing: ShirtIcon,
  education: SchoolIcon,
  pet: PawIcon,
}

/**
 * Claves que el usuario puede elegir al crear o editar una categoría. «other» es
 * exclusiva de las categorías «Otros»; las demás que no aparecen aquí siguen en el
 * mapa para que las categorías que ya las usan se sigan viendo.
 */
export const CATEGORY_ICON_KEYS: readonly string[] = [
  'food',
  'transport',
  'services',
  'health',
  'shopping',
  'home',
  'salary',
  'remittance',
  'cleaning',
  'plant',
  'phone',
  'gym',
  'clothing',
  'education',
  'pet',
]

/** Resuelve el componente de icono de una categoría (fallback: DotsIcon). */
export function getCategoryIcon(iconKey: string): SvgIcon {
  return CATEGORY_ICON_MAP[iconKey] ?? DotsIcon
}

/**
 * Mapa de claves de icono de cuentas, plantillas, planes de ahorro y listas de compras.
 * Una misma clave puede usarse en varias.
 */
export const ACCOUNT_ICON_MAP: Record<string, SvgIcon> = {
  wallet: WalletIcon,
  bank: LandmarkIcon,
  cash: CoinIcon,
  dollar: DollarIcon,
  euro: EuroIcon,
  binance: BinanceIcon,
  card: BriefcaseIcon,
  home: HomeIcon,
  gift: GiftIcon,
  shopping: ShoppingCartIcon,
  savings: TargetIcon,
  investment: ChartPieIcon,
  growth: TrendingUpIcon,
  insurance: ShieldCheckIcon,
  subscription: ClockIcon,
  piggy: PiggyBankIcon,
  car: CarIcon,
  nutrition: AppleIcon,
  dental: ToothIcon,
  medical: StethoscopeIcon,
  crypto: BitcoinIcon,
  desktop: DesktopIcon,
  travel: PlaneIcon,
  plant: PlantIcon,
  education: SchoolIcon,
  pet: PawIcon,
  creditCard: CreditCardIcon,
  banknote: BanknoteIcon,
  mobile: PhoneIcon,
  store: StoreIcon,
  world: WorldIcon,
  gaming: GamepadIcon,
}

/** Claves que el usuario puede elegir para una cuenta. */
export const ACCOUNT_ICON_KEYS: readonly string[] = [
  'wallet',
  'bank',
  'creditCard',
  'banknote',
  'cash',
  'dollar',
  'euro',
  'binance',
  'crypto',
  'mobile',
  'piggy',
  'card',
  'store',
  'world',
  'home',
]

/** Claves que el usuario puede elegir para una plantilla de presupuesto. */
export const TEMPLATE_ICON_KEYS: readonly string[] = [
  'wallet',
  'bank',
  'cash',
  'dollar',
  'euro',
  'binance',
  'card',
  'home',
  'gift',
  'shopping',
  'savings',
  'investment',
  'growth',
  'insurance',
  'subscription',
]

/** Claves que el usuario puede elegir para un plan de ahorro o una lista de compras. */
export const PLAN_ICON_KEYS: readonly string[] = [
  'piggy',
  'bank',
  'dollar',
  'euro',
  'binance',
  'crypto',
  'card',
  'home',
  'car',
  'travel',
  'medical',
  'dental',
  'nutrition',
  'gaming',
  'gift',
  'shopping',
  'desktop',
  'education',
  'pet',
  'plant',
]

const ICON_NAMES: Record<string, string> = {
  food: 'Comida',
  transport: 'Transporte',
  services: 'Servicios',
  health: 'Salud',
  shopping: 'Compras',
  home: 'Casa',
  salary: 'Trabajo',
  remittance: 'Regalo',
  cleaning: 'Limpieza',
  plant: 'Planta',
  phone: 'Teléfono',
  gym: 'Gimnasio',
  clothing: 'Ropa',
  education: 'Educación',
  pet: 'Mascota',
  wallet: 'Billetera',
  bank: 'Banco',
  creditCard: 'Tarjeta',
  banknote: 'Billete',
  cash: 'Moneda',
  dollar: 'Dólar',
  euro: 'Euro',
  binance: 'Binance',
  crypto: 'Bitcoin',
  mobile: 'Teléfono',
  piggy: 'Alcancía',
  card: 'Maletín',
  store: 'Tienda',
  world: 'Mundo',
  gift: 'Regalo',
  savings: 'Diana',
  investment: 'Gráfico',
  growth: 'Crecimiento',
  insurance: 'Escudo',
  subscription: 'Reloj',
  car: 'Carro',
  travel: 'Viaje',
  medical: 'Medicina',
  dental: 'Diente',
  nutrition: 'Manzana',
  gaming: 'Videojuegos',
  desktop: 'Computadora',
}

/** Nombre en español de un icono que se puede elegir. */
export const iconName = (iconKey: string): string => ICON_NAMES[iconKey] ?? ''

/** Resuelve el componente de icono de una cuenta (fallback: WalletIcon). */
export function getAccountIcon(iconKey: string | undefined): SvgIcon {
  return (iconKey && ACCOUNT_ICON_MAP[iconKey]) || WalletIcon
}

/**
 * «Otros» de cada tipo: recibe lo que el usuario no clasificó y es la categoría con
 * la que arranca un movimiento nuevo.
 */
export const OTHER_CATEGORY_IDS: Readonly<Record<TransactionType, string>> = {
  expense: 'cat_other_exp',
  income: 'cat_other_inc',
}

/** Gasto que deja completar un plan de ahorro (`completeGoal`). */
export const GOALS_CATEGORY_ID = 'cat_goals'

/**
 * Categorías que el usuario no ve en sus listados. Solo aparecen donde ya hay datos
 * que las usan (movimientos, historial). «Compras» es el destino por defecto de una
 * compra sin categoría (`confirmPurchase`) y «Planes de ahorro» el de un plan
 * completado, así que tienen que existir siempre.
 */
const HIDDEN_CATEGORY_IDS: readonly string[] = ['cat_shopping', GOALS_CATEGORY_ID]

/**
 * Categorías del sistema: no se editan ni se borran, y se vuelven a sembrar aunque
 * el usuario las hubiera borrado antes de serlo.
 */
export const SYSTEM_CATEGORY_IDS: readonly string[] = [
  ...HIDDEN_CATEGORY_IDS,
  ...Object.values(OTHER_CATEGORY_IDS),
]

export const isSystemCategory = (id: string | undefined): boolean =>
  !!id && SYSTEM_CATEGORY_IDS.includes(id)

const OTHER_IDS: readonly string[] = Object.values(OTHER_CATEGORY_IDS)

/**
 * Categorías que el usuario puede ver y elegir, con «Otros» siempre al final. `keep`
 * conserva una categoría oculta que ya está en uso (p. ej. al editar un movimiento que
 * ya la tiene).
 */
export function userCategories<T extends { id: string }>(categories: T[], keep?: string): T[] {
  const visible = categories.filter((c) => !HIDDEN_CATEGORY_IDS.includes(c.id) || c.id === keep)
  return [
    ...visible.filter((c) => !OTHER_IDS.includes(c.id)),
    ...visible.filter((c) => OTHER_IDS.includes(c.id)),
  ]
}

/** Ya hay otra categoría del mismo tipo con ese nombre (sin distinguir mayúsculas). */
export function isDuplicateCategoryName(
  categories: { id: string; name: string; kind: TransactionType }[],
  name: string,
  kind: TransactionType,
  exceptId?: string
): boolean {
  const n = name.trim().toLowerCase()
  if (!n) return false
  return categories.some(
    (c) => c.id !== exceptId && c.kind === kind && c.name.trim().toLowerCase() === n
  )
}

/** El «Otros» de gasto y «Planes de ahorro» no admiten presupuesto. */
export const admitsBudget = (categoryId: string): boolean =>
  categoryId !== OTHER_CATEGORY_IDS.expense && categoryId !== GOALS_CATEGORY_ID

/** Categorías de gasto que admiten presupuesto. */
export function budgetableCategories<T extends { id: string; kind: TransactionType }>(
  categories: T[],
  keep?: string
): T[] {
  return userCategories(categories, keep).filter(
    (c) => c.kind === 'expense' && admitsBudget(c.id)
  )
}

/**
 * Categoría con la que arranca el formulario de un movimiento: «Otros» de su tipo,
 * o vacía si no existe.
 */
export function initialCategoryId(categories: Category[], type: TransactionType): string {
  const other = OTHER_CATEGORY_IDS[type]
  return categories.some((c) => c.id === other && c.kind === type) ? other : ''
}

/**
 * Categorías sembradas en la primera carga. IDs fijos (no generateId) para que
 * el sembrado sea idempotente entre recargas y los presupuestos/transacciones
 * que las referencian se mantengan estables.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  // Gastos
  { id: 'cat_food', name: 'Comida', kind: 'expense', icon: 'food', color: 'var(--rate-binance)', isDefault: true },
  { id: 'cat_transport', name: 'Transporte', kind: 'expense', icon: 'transport', color: 'var(--rate-eur)', isDefault: true },
  { id: 'cat_services', name: 'Servicios', kind: 'expense', icon: 'services', color: 'var(--rate-usd)', isDefault: true },
  { id: 'cat_shopping', name: 'Compras', kind: 'expense', icon: 'shopping', color: 'var(--chart-4)', isDefault: true },
  { id: 'cat_health', name: 'Salud', kind: 'expense', icon: 'health', color: '#ef4444', isDefault: true },
  { id: 'cat_other_exp', name: 'Otros', kind: 'expense', icon: 'other', color: 'var(--muted-foreground)', isDefault: true },
  { id: GOALS_CATEGORY_ID, name: 'Planes de ahorro', kind: 'expense', icon: 'savings', color: 'var(--wallet-green)', isDefault: true },
  // Ingresos
  { id: 'cat_salary', name: 'Salario', kind: 'income', icon: 'salary', color: 'var(--rate-usd)', isDefault: true },
  { id: 'cat_remittance', name: 'Remesas', kind: 'income', icon: 'remittance', color: 'var(--rate-eur)', isDefault: true },
  { id: 'cat_other_inc', name: 'Otros', kind: 'income', icon: 'other', color: 'var(--muted-foreground)', isDefault: true },
]
