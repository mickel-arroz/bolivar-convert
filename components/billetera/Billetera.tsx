'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useWallet, Account, Transaction, TransactionType } from '@/hooks/useWallet'
import { useRates } from '@/hooks/useRates'
import { deviceStorage } from '@/lib/deviceStorage'
import { SectionHeader } from '@/components/SectionHeader'
import { Loader } from '@/components/ui/Loader'
import { Tabs, TabsList, TabsTab, TabsPanel } from '@/components/ui/tabs'
import { WalletIcon, ChartPieIcon, TargetIcon, AlertIcon } from '@/components/icons'
import { MigrationPrompt } from './MigrationPrompt'
import { WalletTab } from './types'
import { WalletDialogs } from './dialogs'
import { ResumenTab } from './ResumenTab'
import { EstadisticasTab } from './EstadisticasTab'
import { PresupuestoTab } from './PresupuestoTab'
import { AccountFormDialog } from './AccountFormDialog'
import { TransactionFormDialog } from './TransactionFormDialog'
import { GoalContributionDialog } from './GoalContributionDialog'
import { TransferFormDialog } from './TransferFormDialog'
import { CategoryManagerDialog } from './CategoryManagerDialog'
import { BudgetFormDialog } from './BudgetFormDialog'
import { NewExpenseShortcut } from './NewExpenseShortcut'
import { FloatingExpenseButton, QuickActions } from './QuickActions'

const ACTIVE_TAB_KEY = 'billetera_active_tab'

const WALLET_TABS: WalletTab[] = ['resumen', 'estadisticas', 'presupuesto']

/** En el teléfono, el nombre va debajo del icono para que quepan las tres. */
const TAB_CLASS = 'max-sm:flex-col max-sm:gap-0.5 max-sm:px-1 max-sm:text-xs'

const isWalletTab = (value: string | null): value is WalletTab =>
  value !== null && (WALLET_TABS as string[]).includes(value)

export function Billetera() {
  const wallet = useWallet()
  const ratesState = useRates()
  const { rates } = ratesState
  const [activeTab, setActiveTab] = useState<WalletTab>('resumen')
  useEffect(() => {
    const saved = deviceStorage.get(ACTIVE_TAB_KEY)
    if (isWalletTab(saved)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab(saved)
    }
  }, [])

  const handleTabChange = (value: string) => {
    if (!isWalletTab(value)) return
    setActiveTab(value)
    deviceStorage.set(ACTIVE_TAB_KEY, value)
  }

  const { computeStats } = wallet
  const stats = useMemo(() => computeStats(rates), [computeStats, rates])

  // Estado de los diálogos
  const [accountDialog, setAccountDialog] = useState<{ open: boolean; editing: Account | null }>({
    open: false,
    editing: null,
  })
  const [txDialog, setTxDialog] = useState<{
    open: boolean
    editing: Transaction | null
    type: TransactionType
  }>({ open: false, editing: null, type: 'expense' })
  /** El acceso directo no reemplaza un movimiento que ya se está escribiendo. */
  const openRequestedExpense = useCallback(
    () => setTxDialog((d) => (d.open ? d : { open: true, editing: null, type: 'expense' })),
    []
  )
  const [transferOpen, setTransferOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [goalMovementId, setGoalMovementId] = useState<string | null>(null)
  const [budgetDialog, setBudgetDialog] = useState<{ open: boolean; presetCategoryId: string | null }>({
    open: false,
    presetCategoryId: null,
  })

  const dialogs = useMemo<WalletDialogs>(
    () => ({
      openNewAccount: () => setAccountDialog({ open: true, editing: null }),
      openEditAccount: (account) => setAccountDialog({ open: true, editing: account }),
      openNewTransaction: (type = 'expense') => setTxDialog({ open: true, editing: null, type }),
      openEditTransaction: (tx) => setTxDialog({ open: true, editing: tx, type: tx.type }),
      openTransfer: () => setTransferOpen(true),
      openCategories: () => setCategoriesOpen(true),
      openBudget: (categoryId) => setBudgetDialog({ open: true, presetCategoryId: categoryId ?? null }),
      openEditGoalMovement: (movementId) => setGoalMovementId(movementId),
    }),
    []
  )

  return (
    <>
      <Suspense>
        <NewExpenseShortcut
          ready={wallet.isMounted}
          hasAccounts={wallet.state.accounts.length > 0}
          onRequest={openRequestedExpense}
        />
      </Suspense>
      <div className="flex flex-col gap-5 pb-2 animate-in fade-in duration-500">
        <SectionHeader title="Billetera" ratesState={ratesState} />

        {wallet.isMounted && <MigrationPrompt cloudHasData={wallet.hasData} />}

        {wallet.loadError && (
          <p className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertIcon className="size-4 shrink-0" />
            No se pudieron cargar tus datos de la nube. Revisa tu conexión y recarga la página.
          </p>
        )}
        {wallet.syncError && !wallet.loadError && (
          <p className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertIcon className="size-4 shrink-0" />
            Algunos cambios no se guardaron en la nube. Se reintentará con tu próxima acción.
          </p>
        )}

        {!wallet.isMounted ? (
          <div className="flex justify-center py-20">
            <Loader size="lg" />
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <div className="flex items-end gap-3 max-lg:flex-col lg:items-center">
              <TabsList>
                <TabsTab value="resumen" className={TAB_CLASS}>
                  <WalletIcon className="size-4" /> <span>Resumen</span>
                </TabsTab>
                <TabsTab value="estadisticas" className={TAB_CLASS}>
                  <ChartPieIcon className="size-4" /> <span>Estadísticas</span>
                </TabsTab>
                <TabsTab value="presupuesto" className={TAB_CLASS}>
                  <TargetIcon className="size-4" /> <span>Presupuestos</span>
                </TabsTab>
              </TabsList>
              <QuickActions dialogs={dialogs} accountCount={wallet.state.accounts.length} />
            </div>

            <TabsPanel value="resumen">
              <ResumenTab wallet={wallet} rates={rates} dialogs={dialogs} />
            </TabsPanel>
            <TabsPanel value="estadisticas">
              <EstadisticasTab wallet={wallet} />
            </TabsPanel>
            <TabsPanel value="presupuesto">
              <PresupuestoTab wallet={wallet} stats={stats} dialogs={dialogs} rates={rates} />
            </TabsPanel>
          </Tabs>
        )}

        {/* Diálogos */}
        <AccountFormDialog
          open={accountDialog.open}
          onOpenChange={(open) => setAccountDialog((d) => ({ ...d, open }))}
          wallet={wallet}
          editing={accountDialog.editing}
        />
        <TransactionFormDialog
          open={txDialog.open}
          onOpenChange={(open) => setTxDialog((d) => ({ ...d, open }))}
          wallet={wallet}
          editing={txDialog.editing}
          defaultType={txDialog.type}
          rates={rates}
        />
        <TransferFormDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          wallet={wallet}
          rates={rates}
        />
        <CategoryManagerDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} wallet={wallet} />
        <GoalContributionDialog
          open={!!goalMovementId}
          onOpenChange={(open) => !open && setGoalMovementId(null)}
          wallet={wallet}
          editingMovementId={goalMovementId}
        />
        <BudgetFormDialog
          open={budgetDialog.open}
          onOpenChange={(open) => setBudgetDialog((d) => ({ ...d, open }))}
          wallet={wallet}
          presetCategoryId={budgetDialog.presetCategoryId}
        />
      </div>

      {/* Fuera del contenedor animado: su `transform` cambiaría la posición fija. */}
      {wallet.isMounted && (
        <FloatingExpenseButton dialogs={dialogs} accountCount={wallet.state.accounts.length} />
      )}
    </>
  )
}
