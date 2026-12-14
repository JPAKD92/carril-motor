import { ImageOff } from 'lucide-react'

/** Recuadro gris para las herramientas que todavía no tienen foto. */
export function SinFoto({ chico }: { chico?: boolean }) {
  return <div className="absolute inset-0 grid place-items-center" style={{ background: 'repeating-linear-gradient(135deg, #d9dde3 0 14px, #cfd4db 14px 28px)' }}>
    <div className="flex flex-col items-center gap-1 text-[#6b7480]"><ImageOff size={chico ? 22 : 34} /><span className={`font-semibold uppercase tracking-wide ${chico ? 'text-[10px]' : 'text-xs'}`}>Foto no disponible</span></div>
  </div>
}
