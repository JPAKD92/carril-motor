import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Template } from '../types'
import { Plus, Edit, Trash2, Copy, ToggleLeft, ToggleRight } from 'lucide-react'

export function Templates() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('templates')
      .select('*, items:template_items(id)')
      .order('name')
    setTemplates(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function toggleActive(t: Template) {
    await supabase.from('templates').update({ is_active: !t.is_active }).eq('id', t.id)
    load()
  }

  async function duplicate(t: Template) {
    const { data: fullTemplate } = await supabase
      .from('templates')
      .select('*, items:template_items(*)')
      .eq('id', t.id)
      .single()
    if (!fullTemplate) return

    const { data: newT } = await supabase
      .from('templates')
      .insert({ name: `${fullTemplate.name} (copia)`, description: fullTemplate.description })
      .select('id')
      .single()
    if (!newT) return

    const items = fullTemplate.items.map((item: Record<string, unknown>) => {
      const { id: _id, template_id: _tid, ...rest } = item
      return { ...rest, template_id: newT.id }
    })
    if (items.length) await supabase.from('template_items').insert(items)
    load()
  }

  async function deleteTemplate(id: string) {
    await supabase.from('templates').delete().eq('id', id)
    setDeleteConfirm(null)
    load()
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900">Plantillas</h1>
        <Link to="/templates/new" className="flex items-center gap-1 bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium hover:bg-gray-800">
          <Plus size={16} /> Nueva plantilla
        </Link>
      </div>

      {templates.length === 0 ? (
        <div className="text-center text-gray-500 py-12">No hay plantillas creadas</div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
          {templates.map(t => (
            <div key={t.id} className="flex items-center px-4 py-3 gap-4">
              <div className="flex-1">
                <span className={`font-medium ${t.is_active ? 'text-gray-900' : 'text-gray-400'}`}>{t.name}</span>
                {t.description && <span className="text-sm text-gray-400 ml-2">{t.description}</span>}
              </div>
              <span className="text-sm text-gray-500">{t.items?.length ?? 0} ítems</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${t.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {t.is_active ? 'Activa' : 'Inactiva'}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => toggleActive(t)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title={t.is_active ? 'Desactivar' : 'Activar'}>
                  {t.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                </button>
                <Link to={`/templates/${t.id}`} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title="Editar">
                  <Edit size={14} />
                </Link>
                <button onClick={() => duplicate(t)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title="Duplicar">
                  <Copy size={14} />
                </button>
                {deleteConfirm === t.id ? (
                  <div className="flex items-center gap-1">
                    <button onClick={() => deleteTemplate(t.id)} className="text-xs bg-red-600 text-white px-2 py-1 rounded">Confirmar</button>
                    <button onClick={() => setDeleteConfirm(null)} className="text-xs text-gray-500 px-2 py-1">Cancelar</button>
                  </div>
                ) : (
                  <button onClick={() => setDeleteConfirm(t.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded hover:bg-gray-100" title="Eliminar">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
