import { createElement } from 'react'
import type { Account } from '@/hooks/useWallet'
import { getAccountIcon } from '@/constants/walletCategories'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { formatMoney } from './format'

interface AccountSelectProps {
  accounts: Account[]
  /** **Disponible** de cada cuenta, junto a su nombre. */
  availableByAccount: ReadonlyMap<string, number>
  value: string
  onChange: (accountId: string) => void
  label: string
  className?: string
}

function AccountOption({ account, available }: { account: Account; available: number }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {createElement(getAccountIcon(account.icon), {
        className: 'size-4 shrink-0',
        style: account.color ? { color: account.color } : undefined,
      })}
      <span className="truncate">{account.name}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">
        ({formatMoney(available, account.currency)})
      </span>
    </span>
  )
}

/** Selector de cuenta con su Disponible entre paréntesis. */
export function AccountSelect({
  accounts,
  availableByAccount,
  value,
  onChange,
  label,
  className,
}: AccountSelectProps) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as string)}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue>
          {(val) => {
            const a = accounts.find((x) => x.id === val)
            return a ? (
              <AccountOption account={a} available={availableByAccount.get(a.id) ?? 0} />
            ) : (
              <span className="text-muted-foreground">Elige una cuenta</span>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {accounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            <AccountOption account={a} available={availableByAccount.get(a.id) ?? 0} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
