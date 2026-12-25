// Shrinks a video on the phone before uploading (720p-ish, ~1.5 Mbit/s, no sound) using the browser's own
// encoder. Best effort: returns null whenever the browser cannot do it, and the caller uploads the original.
export async function compressVideo(file: File, onProgress?: (pct: number) => void): Promise<File | null> {
  try {
    if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null
    const mime = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m))
    if (!mime) return null

    const url = URL.createObjectURL(file)
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.src = url
    try {
      await new Promise<void>((resolve, reject) => {
        const to = setTimeout(() => reject(new Error("metadata timeout")), 10_000)
        video.onloadedmetadata = () => { clearTimeout(to); resolve() }
        video.onerror = () => { clearTimeout(to); reject(new Error("cannot decode")) }
      })
      const dur = video.duration
      if (!Number.isFinite(dur) || dur <= 0 || dur > 120 || !video.videoWidth) return null
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
      const w = Math.max(2, Math.round((video.videoWidth * scale) / 2) * 2)
      const h = Math.max(2, Math.round((video.videoHeight * scale) / 2) * 2)
      const canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext("2d")
      if (!ctx) return null
      const rec = new MediaRecorder(canvas.captureStream(25), { mimeType: mime, videoBitsPerSecond: 1_500_000 })
      const chunks: BlobPart[] = []
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      const done = new Promise<void>((resolve, reject) => {
        rec.onstop = () => resolve()
        rec.onerror = () => reject(new Error("encoder error"))
      })
      let stopped = false
      const stop = () => { if (!stopped) { stopped = true; if (rec.state !== "inactive") rec.stop() } }
      const draw = () => {
        if (stopped) return
        ctx.drawImage(video, 0, 0, w, h)
        onProgress?.(Math.min(99, Math.round((video.currentTime / dur) * 100)))
        if (video.ended) return stop()
        requestAnimationFrame(draw)
      }
      video.onended = stop
      const guard = setTimeout(stop, dur * 2000 + 10_000)
      rec.start(500)
      await video.play()
      draw()
      await done
      clearTimeout(guard)
      const blob = new Blob(chunks, { type: "video/webm" })
      if (!blob.size || blob.size >= file.size) return null
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webm", { type: "video/webm" })
    } finally {
      URL.revokeObjectURL(url)
      video.removeAttribute("src")
    }
  } catch {
    return null
  }
}
