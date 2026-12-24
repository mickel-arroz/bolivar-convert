import { Button } from '@/components/ui/button'
import { PencilIcon, TrashIcon } from '@/components/icons'

interface EditDeleteButtonsProps {
  /** Lo que se edita o elimina, para el nombre de los botones: «Editar cuenta». */
  subject: string
  onEdit: () => void
  /** Sin esto solo se puede editar. */
  onDelete?: () => void
}

/** Lápiz y papelera de una tarjeta. Al tocar con el dedo se separan para que sus zonas no se pisen. */
export function EditDeleteButtons({ subject, onEdit, onDelete }: EditDeleteButtonsProps) {
  return (
    <div className="flex shrink-0 items-center max-md:gap-4 pointer-coarse:gap-4">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onEdit}
        aria-label={`Editar ${subject}`}
        className="[--touch-inset-x:initial]"
      >
        <PencilIcon className="size-4" />
      </Button>
      {onDelete && (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDelete}
          aria-label={`Eliminar ${subject}`}
          className="[--touch-inset-x:initial]"
        >
          <TrashIcon className="size-4" />
        </Button>
      )}
    </div>
  )
}
