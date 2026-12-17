// Cálculo del vencimiento de una factura según las condiciones del proveedor.
// Dos modos: plazo en días (emisión + N) o día fijo del mes (ej. día 15 del mes siguiente).

export interface CondPago {
  plazo_dias: number | null
  pago_dia: number | null
  pago_mes_offset: number | null
}

const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Devuelve la fecha de vencimiento (YYYY-MM-DD) o null si el proveedor se paga por regla (sin fecha calculable). */
export function calcVencimiento(fechaEmision: string | null, cond: CondPago | undefined | null): string | null {
  if (!fechaEmision || !cond) return null
  const [y, m, d] = fechaEmision.split('-').map(Number)
  // Modo día fijo del mes (mismo/siguiente/subsiguiente mes de la emisión)
  if (cond.pago_dia != null && cond.pago_dia > 0) {
    const offset = cond.pago_mes_offset ?? 0
    const base = new Date(y, (m - 1) + offset, 1)
    const diaMax = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
    return toISO(new Date(base.getFullYear(), base.getMonth(), Math.min(cond.pago_dia, diaMax)))
  }
  // Modo plazo en días
  if (cond.plazo_dias != null && cond.plazo_dias > 0) {
    const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() + cond.plazo_dias)
    return toISO(dt)
  }
  return null
}
