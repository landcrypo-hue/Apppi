import type { NextRequest } from "next/server"
import { getDb } from "@/lib/server/cloudflare"
import { errorResponse } from "@/lib/server/http"
import { readShare, readShareMeta } from "@/lib/server/share"
import { parseRange } from "@/lib/server/signed-url"

const T: Record<string, Record<string, string>> = {
  fr: { shareFail: "Le partage a échoué. Utilisez Télécharger.", title: "Votre fichier", download: "Télécharger", share: "Partager", expires: "Lien privé : expire dans {n} min.", back: "Pour revenir à l'application, utilisez le bouton Retour de votre téléphone ou rouvrez Pi Browser.", pdf: "Document PDF", video: "Vidéo", dir: "ltr" },
  en: { shareFail: "Sharing failed. Use Download.", title: "Your file", download: "Download", share: "Share", expires: "Private link: expires in {n} min.", back: "To return to the app, use your phone's Back button or reopen Pi Browser.", pdf: "PDF document", video: "Video", dir: "ltr" },
  ar: { shareFail: "فشلت المشاركة. استخدم التنزيل.", title: "ملفك", download: "تنزيل", share: "مشاركة", expires: "رابط خاص: ينتهي خلال {n} دقيقة.", back: "للعودة إلى التطبيق استخدم زر الرجوع في هاتفك أو أعد فتح Pi Browser.", pdf: "مستند PDF", video: "فيديو", dir: "rtl" },
}
const safeJson = (v: string) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

function landing(meta: { name: string; mime: string; minutesLeft: number }, lang: string): string {
  const t = T[lang] ?? T.en
  const preview = meta.mime.startsWith("image/")
    ? `<img src="?raw=1" alt="${esc(meta.name)}">`
    : meta.mime.startsWith("video/")
      ? `<video src="?raw=1" controls playsinline></video>`
      : `<div class="doc">${esc(meta.mime === "application/pdf" ? t.pdf : meta.name)}</div>`
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(t.title)}</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#f4f5f7;color:#111;padding:16px;display:flex;flex-direction:column;gap:12px;align-items:center}
h1{font-size:18px;margin:4px 0;word-break:break-word;text-align:center}img,video{max-width:100%;max-height:60vh;border-radius:8px;background:#fff}.doc{padding:40px 24px;background:#fff;border-radius:8px;font-weight:600}
.btn{display:block;width:100%;max-width:420px;box-sizing:border-box;text-align:center;padding:16px;border-radius:12px;border:0;font-size:17px;font-weight:600;text-decoration:none;background:#4b2e83;color:#fff}
.btn.alt{background:#fff;color:#4b2e83;border:2px solid #4b2e83}p{font-size:13px;color:#555;text-align:center;max-width:420px;margin:4px 0}</style></head><body>
<h1>${esc(meta.name)}</h1>${preview}
<a class="btn" href="?dl=1" download>${esc(t.download)}</a>
<button class="btn alt" id="sh" hidden>${esc(t.share)}</button>
<p id="msg" style="color:#b00020"></p><p>${esc(t.expires.replace("{n}", String(meta.minutesLeft)))}</p><p>${esc(t.back)}</p>
${`<script>(function(){var b=document.getElementById('sh'),m=document.getElementById('msg');if(!navigator.share||!navigator.canShare)return;var name=${safeJson(meta.name)},file=null;
fetch('?raw=1').then(function(r){return r.blob()}).then(function(bl){file=new File([bl],name,{type:bl.type});if(navigator.canShare({files:[file]}))b.hidden=false}).catch(function(){});
b.onclick=function(){if(!file)return;m.textContent='';navigator.share({files:[file],title:name}).catch(function(e){if(e&&e.name!=='AbortError')m.textContent=${safeJson(t.shareFail)}})}})()</script>`}
</body></html>`
}

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url)
    const tok = url.pathname.split("/").pop() || ""
    const raw = url.searchParams.has("raw")
    const dl = url.searchParams.has("dl")
    const wantsPage = !raw && !dl && (request.headers.get("accept") || "").includes("text/html")
    if (wantsPage) {
      const meta = await readShareMeta(getDb(), tok)
      return new Response(landing(meta, url.searchParams.get("l") ?? "en"), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
        },
      })
    }
    const file = await readShare(getDb(), tok)
    const headers: Record<string, string> = {
      "Content-Type": file.mime,
      "Content-Disposition": `${dl ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    }
    headers["Accept-Ranges"] = "bytes"
    const rangeHeader = request.headers.get("range")
    const range = parseRange(rangeHeader, file.bytes.length)
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${file.bytes.length}` } })
    if (range) {
      const part = file.bytes.subarray(range.start, range.end + 1)
      return new Response(part as unknown as BodyInit, { status: 206, headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${file.bytes.length}`, "Content-Length": String(part.length) } })
    }
    return new Response(file.bytes as unknown as BodyInit, { headers: { ...headers, "Content-Length": String(file.bytes.length) } })
  } catch (error) {
    return errorResponse(error)
  }
}
