// Filtro por medidas del buscador: misma lógica que el buscador estático original.
// Las claves son códigos de rubro del ERP.

export interface MedidaField {
  id: string
  label: string
  placeholder: string
}

export interface MedidaConfig {
  title: string
  fields: MedidaField[]
}

export const MEDIDA_CONFIG: Record<string, MedidaConfig> = {
  '452': { title: 'Medidas Subconjunto', fields: [{ id: 'diam', label: 'Diámetro (mm)', placeholder: 'ej: 75' }] },
  '26': {
    title: 'Medidas Aros Cromados', fields: [
      { id: 'diam', label: 'Diámetro (mm)', placeholder: 'ej: 75' },
      { id: 'r1', label: 'Aro 1', placeholder: 'ej: 1.2' },
      { id: 'r2', label: 'Aro 2', placeholder: 'ej: 1.5' },
      { id: 'r3', label: 'Aro 3', placeholder: 'ej: 2.8' },
      { id: 'r4', label: 'Aro 4', placeholder: '' },
      { id: 'r5', label: 'Aro 5', placeholder: '' },
    ],
  },
  '32': {
    title: 'Medidas Aros Semi Hidráulicos', fields: [
      { id: 'diam', label: 'Diámetro (mm)', placeholder: 'ej: 75' },
      { id: 'r1', label: 'Aro 1', placeholder: 'ej: 1.2' },
      { id: 'r2', label: 'Aro 2', placeholder: 'ej: 1.5' },
      { id: 'r3', label: 'Aro 3', placeholder: 'ej: 2' },
      { id: 'r4', label: 'Aro 4', placeholder: '' },
      { id: 'r5', label: 'Aro 5', placeholder: '' },
    ],
  },
  '29': {
    title: 'Medidas Aros Hidráulicos', fields: [
      { id: 'diam', label: 'Diámetro (mm)', placeholder: 'ej: 75' },
      { id: 'r1', label: 'Aro 1', placeholder: 'ej: 1.5' },
      { id: 'r2', label: 'Aro 2', placeholder: 'ej: 2' },
      { id: 'r3', label: 'Aro 3', placeholder: 'ej: 3' },
      { id: 'r4', label: 'Aro 4', placeholder: '' },
      { id: 'r5', label: 'Aro 5', placeholder: '' },
    ],
  },
  '559': {
    title: 'Medidas Válvulas', fields: [
      { id: 'cabeza', label: 'Cabeza (mm)', placeholder: 'ej: 28' },
      { id: 'vastago', label: 'Vástago (mm)', placeholder: 'ej: 7' },
      { id: 'largo', label: 'Largo (mm)', placeholder: 'ej: 104' },
    ],
  },
  '1008': {
    title: 'Medidas Guía Válvula', fields: [
      { id: 'interior', label: 'Interior (mm)', placeholder: 'ej: 5.5' },
      { id: 'exterior', label: 'Exterior (mm)', placeholder: 'ej: 11' },
      { id: 'largo', label: 'Largo (mm)', placeholder: 'ej: 41' },
    ],
  },
  '421': {
    title: 'Medidas Retén Distrib.', fields: [
      { id: 'interior', label: 'Interior (mm)', placeholder: 'ej: 35' },
      { id: 'exterior', label: 'Exterior (mm)', placeholder: 'ej: 50' },
      { id: 'alto', label: 'Alto (mm)', placeholder: 'ej: 7' },
    ],
  },
  '417': {
    title: 'Medidas Retén Bancada', fields: [
      { id: 'interior', label: 'Interior (mm)', placeholder: 'ej: 80' },
      { id: 'exterior', label: 'Exterior (mm)', placeholder: 'ej: 98' },
      { id: 'alto', label: 'Alto (mm)', placeholder: 'ej: 10' },
    ],
  },
  '1001': {
    title: 'Medidas Asiento Válvula', fields: [
      { id: 'interior', label: 'Interior (mm)', placeholder: 'ej: 30' },
      { id: 'exterior', label: 'Exterior (mm)', placeholder: 'ej: 38' },
      { id: 'alto', label: 'Alto (mm)', placeholder: 'ej: 7' },
    ],
  },
}

export type MedidaValues = Record<string, string>

function numClose(textVal: string | number, searchVal: string, tol: number) {
  const a = parseFloat(String(textVal))
  const b = parseFloat(searchVal)
  if (isNaN(a) || isNaN(b)) return false
  return Math.abs(a - b) <= tol
}

function findDiameter(text: string): number[] {
  const matches = text.match(/(\d+\.?\d*)\s*MM/g)
  if (!matches) return []
  return matches.map(m => parseFloat(m))
}

export function matchMedidas(descText: string, rubroCod: string, v: MedidaValues, tol: number): boolean {
  const text = descText.toUpperCase().replace(/,/g, '.')
  const r = rubroCod

  if (r === '452') {
    if (v.diam) {
      const diams = findDiameter(text)
      if (!diams.length) return false
      if (!diams.some(d => numClose(d, v.diam, tol))) return false
    }
  } else if (r === '26' || r === '32' || r === '29') {
    if (v.diam) {
      const diams = findDiameter(text)
      if (!diams.length) return false
      if (!diams.some(d => numClose(d, v.diam, tol))) return false
    }
    const espMatch = text.match(/(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)(?:\s*[xX]\s*(\d+\.?\d*))?(?:\s*[xX]\s*(\d+\.?\d*))?(?:\s*[xX]\s*(\d+\.?\d*))?/)
    if (espMatch) {
      const espesores = [espMatch[1], espMatch[2], espMatch[3], espMatch[4], espMatch[5]].filter(Boolean)
      const fields = ['r1', 'r2', 'r3', 'r4', 'r5']
      for (let i = 0; i < fields.length; i++) {
        if (v[fields[i]]) {
          if (!espesores[i]) return false
          if (!numClose(espesores[i], v[fields[i]], tol)) return false
        }
      }
    } else if (v.r1) return false
  } else if (r === '559') {
    const m = text.match(/(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)/)
    if (m) {
      if (v.cabeza && !numClose(m[1], v.cabeza, tol)) return false
      if (v.vastago && !numClose(m[2], v.vastago, tol)) return false
      if (v.largo && !numClose(m[3], v.largo, tol)) return false
    } else if (v.cabeza || v.vastago || v.largo) return false
  } else if (r === '1008') {
    const m = text.match(/(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)/)
    if (m) {
      if (v.interior && !numClose(m[1], v.interior, tol)) return false
      if (v.exterior && !numClose(m[2], v.exterior, tol)) return false
      if (v.largo && !numClose(m[3], v.largo, tol)) return false
    } else if (v.interior || v.exterior || v.largo) return false
  } else if (r === '421' || r === '417' || r === '1001') {
    const m = text.match(/(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)\s*[xX]\s*(\d+\.?\d*)/)
    if (m) {
      if (v.interior && !numClose(m[1], v.interior, tol)) return false
      if (v.exterior && !numClose(m[2], v.exterior, tol)) return false
      if (v.alto && !numClose(m[3], v.alto, tol)) return false
    } else if (v.interior || v.exterior || v.alto) return false
  }
  return true
}
