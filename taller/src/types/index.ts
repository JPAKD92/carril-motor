export interface Profile {
  id: string
  email: string
  name: string
  role: 'admin' | 'operator'
  created_at: string
}

export interface Template {
  id: string
  name: string
  description: string
  is_active: boolean
  created_at: string
  updated_at: string
  items?: TemplateItem[]
}

export interface TemplateItem {
  id: string
  template_id: string
  type: 'service' | 'part'
  description: string
  default_quantity: number
  default_brand: string
  default_measure: string
  default_notes: string
  sort_order: number
  is_active: boolean
}

export interface Provider {
  id: string
  name: string
  phone: string
  notes: string
  is_active: boolean
  created_at: string
}

export interface ProviderCost {
  id: string
  work_order_id: string
  provider_id: string
  amount: number
  is_paid: boolean
  paid_amount: number
  notes: string
  created_at: string
}

export type OrderStatus = 'not_started' | 'in_progress' | 'finished' | 'delivered' | 'abandoned'
export type DepositStatus = 'with_deposit' | 'without_deposit'

export interface WorkOrder {
  id: string
  order_number: number
  client_name: string
  client_phone: string
  vehicle_brand: string
  vehicle_model: string
  vehicle_year: number | null
  engine: string
  budget_number: string
  deposit_status: DepositStatus
  status: OrderStatus
  general_notes: string
  internal_notes: string
  provider_id: string | null
  piezas: string[]
  municipio: boolean
  created_by: string | null
  created_at: string
  updated_at: string
  items?: WorkOrderItem[]
  images?: WorkOrderImage[]
  components?: ReceivedComponent[]
  templates?: { template_id: string; templates: Template }[]
  provider?: Provider | null
  costs?: ProviderCost[]
}

export interface WorkOrderItem {
  id: string
  work_order_id: string
  template_item_id: string | null
  type: 'service' | 'part'
  description: string
  quantity: number
  brand: string
  measure: string
  notes: string
  is_applicable: boolean
  sort_order: number
  provider_id: string | null
}

export interface WorkOrderImage {
  id: string
  work_order_id: string
  storage_path: string
  label: string
  created_at: string
}

export interface ReceivedComponent {
  id: string
  work_order_id: string
  quantity: number
  description: string
  notes: string
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  not_started: 'Sin comenzar',
  in_progress: 'En proceso',
  finished: 'Terminado',
  delivered: 'Entregado',
  abandoned: 'Abandonado',
}

export const STATUS_COLORS: Record<OrderStatus, string> = {
  not_started: 'bg-gray-200 text-gray-800',
  in_progress: 'bg-blue-100 text-blue-800',
  finished: 'bg-green-100 text-green-800',
  delivered: 'bg-purple-100 text-purple-800',
  abandoned: 'bg-red-100 text-red-800',
}

export const DEPOSIT_LABELS: Record<DepositStatus, string> = {
  with_deposit: 'Con seña',
  without_deposit: 'Sin seña',
}
