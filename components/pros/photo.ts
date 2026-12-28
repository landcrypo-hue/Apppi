// Cuts the middle square out of a phone photo and returns it as a small JPEG data URL.
export async function squareJpeg(file: File, size: number, quality: number, maxChars: number): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error("Could not read the image"))
      i.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (!side) throw new Error("Could not read the image")
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = size
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Could not read the image")
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, size, size)
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
    let q = quality
    let out = canvas.toDataURL("image/jpeg", q)
    while (out.length - 23 > maxChars && q > 0.3) {
      q -= 0.1
      out = canvas.toDataURL("image/jpeg", q)
    }
    return out
  } finally {
    URL.revokeObjectURL(url)
  }
}
