// Comprime imágenes en el navegador antes de subirlas a Supabase Storage.
// Redimensiona a un máximo de 1600px y exporta JPEG con calidad 0.75 (~150-300 KB).
const MAX_DIMENSION = 1600
const QUALITY = 0.75

export async function compressImage(file: File): Promise<File> {
  // No comprimir archivos que no son imágenes o ya muy livianos
  if (!file.type.startsWith('image/') || file.size < 150 * 1024) return file

  const bitmap = await createImageBitmap(file)
  let { width, height } = bitmap

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const scale = MAX_DIMENSION / Math.max(width, height)
    width = Math.round(width * scale)
    height = Math.round(height * scale)
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/jpeg', QUALITY)
  )
  if (!blob || blob.size >= file.size) return file

  const newName = file.name.replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], newName, { type: 'image/jpeg' })
}
