import { Metadata } from 'next'
import { NotFoundView } from '@/components/NotFoundView'

export const metadata: Metadata = {
  title: 'Página no encontrada | Bolívar Convert',
}

export default function NotFound() {
  return (
    <div className="container mx-auto px-4 pb-8 md:pb-12">
      <NotFoundView />
    </div>
  )
}
