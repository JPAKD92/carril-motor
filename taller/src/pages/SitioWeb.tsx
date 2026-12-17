import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressImage } from '../lib/compressImage'
import { Upload, Trash2, ArrowUp, ArrowDown, Eye, EyeOff, ExternalLink } from 'lucide-react'

interface Slide {
  id: string
  storage_path: string
  alt: string
  orden: number
  activo: boolean
}

const publicUrl = (path: string) =>
  supabase.storage.from('sitio').getPublicUrl(path).data.publicUrl

export function SitioWeb() {
  const [slides, setSlides] = useState<Slide[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('sitio_carrusel').select('*').order('orden')
    setSlides((data ?? []) as Slide[])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function handleFiles(files: FileList) {
    setError('')
    setUploading(true)
    let orden = slides.length ? Math.max(...slides.map(s => s.orden)) + 1 : 0
    for (const file of Array.from(files)) {
      try {
        const img = await compressImage(file)
        const ext = img.name.split('.').pop() || 'jpg'
        const path = `carrusel/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const { error: upErr } = await supabase.storage.from('sitio').upload(path, img, {
          contentType: img.type, upsert: false,
        })
        if (upErr) { setError('No se pudo subir: ' + upErr.message); break }
        const { error: insErr } = await supabase.from('sitio_carrusel').insert({
          storage_path: path, alt: '', orden, activo: true,
        })
        if (insErr) { setError('No se pudo registrar: ' + insErr.message); break }
        orden++
      } catch (e) {
        setError('Error procesando la imagen: ' + (e instanceof Error ? e.message : String(e)))
        break
      }
    }
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
    load()
  }

  async function saveAlt(s: Slide, alt: string) {
    if (alt === s.alt) return
    await supabase.from('sitio_carrusel').update({ alt }).eq('id', s.id)
    setSlides(prev => prev.map(x => x.id === s.id ? { ...x, alt } : x))
  }

  async function toggleActivo(s: Slide) {
    await supabase.from('sitio_carrusel').update({ activo: !s.activo }).eq('id', s.id)
    load()
  }

  async function move(s: Slide, dir: -1 | 1) {
    const sorted = [...slides].sort((a, b) => a.orden - b.orden)
    const idx = sorted.findIndex(x => x.id === s.id)
    const swap = sorted[idx + dir]
    if (!swap) return
    // intercambiar el orden de los dos vecinos
    await supabase.from('sitio_carrusel').update({ orden: swap.orden }).eq('id', s.id)
    await supabase.from('sitio_carrusel').update({ orden: s.orden }).eq('id', swap.id)
    load()
  }

  async function remove(s: Slide) {
    if (!confirm('¿Borrar esta imagen del carrusel de la web? Es definitivo.')) return
    await supabase.storage.from('sitio').remove([s.storage_path])
    await supabase.from('sitio_carrusel').delete().eq('id', s.id)
    load()
  }

  const activas = slides.filter(s => s.activo).length

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h1 className="text-xl font-bold text-gray-900">Carrusel del sitio web</h1>
        <a href="https://carrilmotor.com.ar" target="_blank" rel="noopener"
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
          <ExternalLink size={14} /> Ver la web
        </a>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Estas son las fotos que rotan en la portada de <b>carrilmotor.com.ar</b>. Se redimensionan solas al subirlas.
        La web se actualiza sola: {activas} activa(s) de {slides.length}.
      </p>

      <label className={`flex items-center justify-center gap-2 border-2 border-dashed rounded-lg p-6 cursor-pointer text-sm mb-5 ${
        uploading ? 'border-gray-200 text-gray-400' : 'border-gray-300 text-gray-600 hover:border-gray-500'
      }`}>
        <Upload size={18} />
        {uploading ? 'Subiendo y redimensionando...' : 'Subir fotos (podés elegir varias)'}
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" disabled={uploading}
          onChange={e => { if (e.target.files?.length) handleFiles(e.target.files) }} />
      </label>

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm p-3 rounded mb-4">{error}</div>}

      {slides.length === 0 ? (
        <div className="text-center text-gray-400 py-12 bg-white border border-gray-200 rounded-lg">
          Todavía no hay fotos en el carrusel.
        </div>
      ) : (
        <div className="space-y-3">
          {slides.sort((a, b) => a.orden - b.orden).map((s, i) => (
            <div key={s.id} className={`flex items-center gap-3 bg-white border rounded-lg p-3 ${s.activo ? 'border-gray-200' : 'border-gray-200 opacity-60'}`}>
              <div className="flex flex-col gap-0.5 shrink-0">
                <button onClick={() => move(s, -1)} disabled={i === 0}
                  className="text-gray-400 hover:text-gray-800 disabled:opacity-30" title="Subir"><ArrowUp size={16} /></button>
                <button onClick={() => move(s, 1)} disabled={i === slides.length - 1}
                  className="text-gray-400 hover:text-gray-800 disabled:opacity-30" title="Bajar"><ArrowDown size={16} /></button>
              </div>
              <img src={publicUrl(s.storage_path)} alt={s.alt}
                className="w-28 h-20 object-cover rounded border border-gray-200 shrink-0 bg-gray-100" />
              <div className="flex-1 min-w-0">
                <label className="block text-xs text-gray-400 mb-1">Descripción (para Google y accesibilidad)</label>
                <input defaultValue={s.alt} onBlur={e => saveAlt(s, e.target.value.trim())}
                  placeholder="Ej: Tapa de cilindros VW 1.6..."
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
                {!s.activo && <div className="text-xs text-gray-400 mt-1">Oculta en la web</div>}
              </div>
              <div className="flex flex-col gap-1 shrink-0">
                <button onClick={() => toggleActivo(s)}
                  className={`flex items-center gap-1 text-xs px-2 py-1 rounded font-medium ${
                    s.activo ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`} title={s.activo ? 'Ocultar de la web' : 'Mostrar en la web'}>
                  {s.activo ? <><Eye size={13} /> Visible</> : <><EyeOff size={13} /> Oculta</>}
                </button>
                <button onClick={() => remove(s)}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded font-medium text-gray-400 hover:bg-red-50 hover:text-red-600" title="Borrar">
                  <Trash2 size={13} /> Borrar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
