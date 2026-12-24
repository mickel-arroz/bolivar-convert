/** `localStorage` que no falla si el dispositivo lo bloquea: se lee vacío y no se guarda nada. */
export const deviceStorage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {}
  }
}
