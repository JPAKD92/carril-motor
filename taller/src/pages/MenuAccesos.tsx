import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MENU } from '../lib/menu'
import { Eye, EyeOff } from 'lucide-react'

interface U { id: string; name: string | null; role: string }

export function MenuAccesos() {
  const [glob, setGlob] = useState<string[]>([]); const [users, setUsers] = useState<U[]>([]); const [porU, setPorU] = useState<Record<string, string[]>>({}); const [msg, setMsg] = useState('')
  async function load() {
    const [g, u, p] = await Promise.all([supabase.from('suite_menu_global').select('ocultas').eq('id', 1).maybeSingle(), supabase.from('profiles').select('id,name,role').order('name'), supabase.from('suite_menu_usuario').select('user_id,ocultas')])
    setGlob((g.data?.ocultas ?? []) as string[]); setUsers(((u.data ?? []) as U[]).filter(x => x.role !== 'admin'))
    setPorU(Object.fromEntries(((p.data ?? []) as { user_id: string; ocultas: string[] }[]).map(x => [x.user_id, x.ocultas])))
  }
  useEffect(() => { load() }, [])
  const avisar = (e: { message: string } | null) => { setMsg(e ? e.message : 'Guardado. Cada usuario lo ve al recargar la página.'); window.dispatchEvent(new Event('menu-cambio')) }
  async function toggleGlobal(k: string) {
    const n = glob.includes(k) ? glob.filter(x => x !== k) : [...glob, k]; setGlob(n)
    const { error } = await supabase.from('suite_menu_global').update({ ocultas: n, updated_at: new Date().toISOString() }).eq('id', 1); avisar(error)
  }
  async function toggleUser(uid: string, k: string) {
    const cur = porU[uid] ?? []; const n = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k]; setPorU({ ...porU, [uid]: n })
    const { error } = await supabase.from('suite_menu_usuario').upsert({ user_id: uid, ocultas: n, updated_at: new Date().toISOString() }); avisar(error)
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Menú y accesos</h1>
      <p className="text-sm text-gray-500 max-w-3xl">Apagá las secciones que hoy no se usan (no se borra nada: se vuelven a prender cuando quieras) y elegí qué ve cada usuario. Los administradores ven todo lo que esté prendido. Las secciones marcadas “solo admin” nunca se muestran a operadores.</p>
      {msg && <div className="text-sm bg-blue-50 text-blue-900 rounded-lg p-2.5 w-fit">{msg}</div>}
      <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
        <table className="text-sm w-full">
          <thead><tr className="text-xs text-gray-500 border-b"><th className="text-left p-2.5 pl-4">Sección</th><th className="p-2.5">En uso</th>{users.map(u => <th key={u.id} className="p-2.5 font-medium whitespace-nowrap">{u.name ?? 'Usuario'}</th>)}</tr></thead>
          <tbody>{MENU.map(g => [
            <tr key={g.title ?? 'gral'} className="bg-gray-50"><td colSpan={2 + users.length} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">{g.title ?? 'General'}</td></tr>,
            ...g.items.map(it => { const off = glob.includes(it.to); const Icon = it.icon
              return <tr key={it.to + it.label} className="border-t border-gray-100">
                <td className={`p-2.5 pl-4 ${off ? 'text-gray-400' : ''}`}><span className="inline-flex items-center gap-2"><Icon size={15} />{it.label}{it.adminOnly && <span className="text-[10px] bg-gray-100 text-gray-500 rounded px-1.5">solo admin</span>}</span></td>
                <td className="p-2.5 text-center">{it.fijo ? <span className="text-xs text-gray-400">siempre</span> :
                  <button onClick={() => toggleGlobal(it.to)} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${off ? 'bg-gray-100 text-gray-500' : 'bg-green-100 text-green-800'}`}>{off ? <><EyeOff size={13} /> Oculta</> : <><Eye size={13} /> Visible</>}</button>}</td>
                {users.map(u => <td key={u.id} className="p-2.5 text-center">{it.adminOnly || it.fijo ? <span className="text-gray-300">—</span> :
                  <input type="checkbox" className="w-4 h-4" disabled={off} checked={!off && !(porU[u.id] ?? []).includes(it.to)} onChange={() => toggleUser(u.id, it.to)} />}</td>)}
              </tr> })])}</tbody>
        </table>
      </div>
    </div>
  )
}
