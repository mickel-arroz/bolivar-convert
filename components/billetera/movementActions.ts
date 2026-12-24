import type { DeleteTarget } from './DeleteMovementDialog'
import type { FeedItem } from './feed'

export interface EditTarget {
  kind: 'tx' | 'goalMovement'
  id: string
}

export interface MovementActions {
  edit: EditTarget | null
  remove: DeleteTarget
}

/** Los traspasos entre cuentas no se editan; los de presupuestos y los de un plan completado, nada. */
export function movementActions(item: FeedItem): MovementActions {
  switch (item.kind) {
    case 'tx': {
      const target = { kind: item.kind, id: item.id }
      return { edit: target, remove: target }
    }
    case 'transfer':
      return { edit: null, remove: { kind: item.kind, id: item.id } }
    case 'goalMovement': {
      const locked = item.movement.direction === 'transfer' && item.movement.locked
      const target = locked ? null : { kind: item.kind, id: item.id }
      return { edit: target, remove: target }
    }
    case 'budgetTransfer':
      return { edit: null, remove: null }
  }
}
