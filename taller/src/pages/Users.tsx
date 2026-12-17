import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import type { Profile } from '../types'
import { Plus, Trash2, KeyRound, X } from 'lucide-react'

export function Users() {
  const { profile } = useAuth()
  const [users, setUsers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'admin' | 'operator'>('operator')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // cambio de contraseña
  const [pwUser, setPwUser] = useState<Profile | null>(null)
  const [newPw, setNewPw] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwOk, setPwOk] = useState('')

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('profiles').select('*').order('created_at')
    setUsers(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function createUser() {
    if (!email || !name || !password) return
    setSaving(true)
    setError('')

    // el alta la hace una función segura en el servidor (el registro público está cerrado)
    const { error: fnError } = await supabase.functions.invoke('create-user', {
      body: { email, password, name, role },
    })
    if (fnError) {
      let msg = fnError.message
      const ctx = (fnError as { context?: Response }).context
      if (ctx) {
        try { msg = (await ctx.json()).error ?? msg } catch { /* respuesta sin json */ }
      }
      setError(msg)
      setSaving(false)
      return
    }

    setShowForm(false)
    setEmail(''); setName(''); setPassword(''); setRole('operator')
    setSaving(false)
    load()
  }

  async function deleteUser(u: Profile) {
    if (!confirm(`¿Borrar el usuario "${u.name}" (${u.email})? No va a poder entrar más. Sus órdenes y pedidos quedan en el historial.`)) return
    setError('')
    const { error: rpcError } = await supabase.rpc('admin_delete_user', { target: u.id })
    if (rpcError) { setError('No se pudo borrar: ' + rpcError.message); return }
    load()
  }

  function openPw(u: Profile) {
    setPwUser(u); setNewPw(''); setPwError(''); setPwOk('')
  }

  async function guardarPw() {
    if (!pwUser || newPw.length < 6) { setPwError('La contraseña debe tener al menos 6 caracteres'); return }
    setPwSaving(true); setPwError('')
    const { error: fnError } = await supabase.functions.invoke('set-user-password', {
      body: { user_id: pwUser.id, password: newPw },
    })
    setPwSaving(false)
    if (fnError) {
      let msg = fnError.message
      const ctx = (fnError as { context?: Response }).context
      if (ctx) { try { msg = (await ctx.json()).error ?? msg } catch { /* sin json */ } }
      setPwError(msg)
      return
    }
    setPwOk(`Contraseña actualizada para ${pwUser.name}.`)
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900">Usuarios</h1>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1 bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium hover:bg-gray-800">
          <Plus size={16} /> Nuevo usuario
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
          {error && <div className="bg-red-50 text-red-700 p-3 rounded mb-3 text-sm">{error}</div>}
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nombre</label>
              <input value={name} onChange={e => setName(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Contraseña</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs text-gray-500 mb-1">Rol</label>
                <select value={role} onChange={e => setRole(e.target.value as 'admin' | 'operator')}
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm">
                  <option value="operator">Operador</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              <button onClick={createUser} disabled={saving} className="bg-gray-900 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                {saving ? '...' : 'Crear'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
        {users.map(u => (
          <div key={u.id} className="flex items-center px-4 py-3 gap-4 text-sm">
            <span className="font-medium text-gray-900 flex-1">{u.name}</span>
            <span className="text-gray-500">{u.email}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${u.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>
              {u.role === 'admin' ? 'Administrador' : 'Operador'}
            </span>
            <button onClick={() => openPw(u)} className="text-gray-300 hover:text-gray-800" title="Cambiar contraseña">
              <KeyRound size={16} />
            </button>
            {u.id !== profile?.id ? (
              <button onClick={() => deleteUser(u)} className="text-gray-300 hover:text-red-600" title="Borrar usuario">
                <Trash2 size={16} />
              </button>
            ) : (
              <span className="w-4" title="Tu usuario">&nbsp;</span>
            )}
          </div>
        ))}
      </div>

      {pwUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => setPwUser(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900">Cambiar contraseña</h2>
              <button onClick={() => setPwUser(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>
            <div className="bg-gray-50 rounded p-2.5 mb-3 text-sm">
              <div className="font-medium text-gray-900">{pwUser.name}</div>
              <div className="text-gray-500 text-xs">{pwUser.email}</div>
            </div>
            {pwOk ? (
              <div className="bg-green-50 border border-green-200 text-green-800 text-sm p-3 rounded">
                {pwOk} Ya puede entrar con la nueva contraseña.
              </div>
            ) : (
              <>
                {pwError && <div className="bg-red-50 text-red-700 p-2.5 rounded mb-3 text-sm">{pwError}</div>}
                <label className="block text-xs text-gray-500 mb-1">Nueva contraseña</label>
                <input type="text" value={newPw} onChange={e => setNewPw(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') guardarPw() }}
                  placeholder="Mínimo 6 caracteres" autoFocus
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm mb-1" />
                <p className="text-xs text-gray-400 mb-4">Se muestra en claro para que puedas pasársela. Anotala antes de cerrar.</p>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setPwUser(null)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Cancelar</button>
                  <button onClick={guardarPw} disabled={pwSaving || newPw.length < 6}
                    className="bg-gray-900 text-white px-5 py-2 rounded text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                    {pwSaving ? 'Guardando...' : 'Cambiar'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
