"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Camera, Plus, Trash2 } from "lucide-react"
import { Header } from "@/components/header"
import { BottomNav } from "@/components/bottom-nav"
import { RequireAuth } from "@/components/require-auth"
import { PRO_CATS, PRO_LANG_LIST, ProAvatar, cardCls } from "@/components/pros/common"
import { squareJpeg } from "@/components/pros/photo"
import { ErrorNote, Field, Loading, inputCls, useBusy, useLoad, type Row } from "@/components/syndic/common"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/contexts/i18n-context"
import { api } from "@/lib/api-client"

interface Form {
  display_name: string
  category: string
  city: string
  country: string
  languages: string[]
  bio: string
  phone: string
  whatsapp: string
  listed: boolean
  offers: Array<{ title: string; price: string }>
}

const EMPTY: Form = { display_name: "", category: "plumbing", city: "", country: "", languages: [], bio: "", phone: "", whatsapp: "", listed: true, offers: [] }

function Editor() {
  const router = useRouter()
  const { t, lang } = useI18n()
  const d = useLoad(() => api<{ profile: Row | null; offers: Row[]; pending: number; contactEnabled: boolean }>("/api/pros/me"), [])
  const [f, setF] = useState<Form | null>(null)
  const { busy, err, run, setErr } = useBusy()
  const [saved, setSaved] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  if (d.loading && !d.data) return <Loading />
  if (!d.data) return <ErrorNote message={d.error} />
  const p = d.data.profile
  const form: Form =
    f ??
    (p
      ? { display_name: p.display_name, category: p.category, city: p.city ?? "", country: p.country ?? "", languages: p.languages ?? [], bio: p.bio ?? "", phone: p.phone ?? "", whatsapp: p.whatsapp ?? "", listed: !!p.listed, offers: d.data.offers.map((o) => ({ title: o.title, price: String(o.price_cents / 100) })) }
      : { ...EMPTY, languages: [lang] })
  const set = (patch: Partial<Form>) => (setSaved(false), setF({ ...form, ...patch }))
  const contactOn = d.data.contactEnabled

  const save = () =>
    run(
      () => api("/api/pros/me", { method: "POST", body: { ...form, offers: form.offers.filter((o) => o.title.trim() || o.price.trim()) } }),
      () => (setSaved(true), setF(null), d.reload()),
    )

  const pickPhoto = async (fl: File | undefined) => {
    if (!fl) return
    setErr("")
    try {
      if (!fl.type.startsWith("image/")) throw new Error(t("pro.photo.notImage"))
      const thumb = await squareJpeg(fl, 96, 0.7, 15_000)
      const photo = await squareJpeg(fl, 480, 0.8, 110_000)
      await run(() => api("/api/pros/me/photo", { method: "POST", body: { thumb, photo } }), d.reload)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="gap-1 px-0" onClick={() => router.push("/services/pros")}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("pro.back")}
      </Button>
      <h1 className="text-xl font-bold">{t("pro.me.title")}</h1>

      {p && p.status !== "active" && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{t("pro.me.hidden")}</p>}
      {p && d.data.pending > 0 && (
        <button type="button" onClick={() => router.push("/services/pros/requests")} className="w-full rounded-md bg-[#fff7e0] p-3 text-start text-sm font-medium text-[#6b4e00] dark:bg-amber-950/40 dark:text-amber-200">
          {t("pro.me.pending", { n: d.data.pending })}
        </button>
      )}

      {p && (
        <div className={`${cardCls} flex items-center gap-3 p-4`}>
          <ProAvatar src={p.photo} name={p.display_name} size={72} />
          <div className="min-w-0 flex-1 space-y-2">
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => (pickPhoto(e.target.files?.[0]), (e.target.value = ""))} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1" disabled={busy} onClick={() => file.current?.click()}>
                <Camera className="h-4 w-4" /> {p.photo ? t("pro.photo.change") : t("pro.photo.add")}
              </Button>
              {p.photo && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api("/api/pros/me/photo", { method: "DELETE" }), d.reload)}>
                  {t("pro.photo.remove")}
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{p.photo_hidden ? t("pro.photo.hiddenNote") : t("pro.photo.hint")}</p>
          </div>
        </div>
      )}

      <div className={`${cardCls} space-y-3 p-4`}>
        <Field label={t("pro.f.name")}>
          <input className={inputCls} maxLength={60} value={form.display_name} onChange={(e) => set({ display_name: e.target.value })} />
        </Field>
        <Field label={t("pro.f.category")}>
          <select className={inputCls} value={form.category} onChange={(e) => set({ category: e.target.value })}>
            {PRO_CATS.map((c) => (
              <option key={c} value={c}>{t("pro.cat." + c)}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("pro.f.city")}>
            <input className={inputCls} maxLength={60} value={form.city} onChange={(e) => set({ city: e.target.value })} />
          </Field>
          <Field label={t("pro.f.country")}>
            <input className={inputCls} maxLength={60} value={form.country} onChange={(e) => set({ country: e.target.value })} />
          </Field>
        </div>
        <Field label={t("pro.f.langs")}>
          <div className="flex flex-wrap gap-2">
            {PRO_LANG_LIST.map((l) => {
              const on = form.languages.includes(l.code)
              return (
                <button key={l.code} type="button" aria-pressed={on} onClick={() => set({ languages: on ? form.languages.filter((x) => x !== l.code) : [...form.languages, l.code] })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${on ? "border-[#1e3a8a] bg-[#1e3a8a] text-white" : "border-[#d7ddf0] bg-[#fffdf8] text-foreground dark:border-slate-700 dark:bg-slate-900"}`}>
                  {l.label}
                </button>
              )
            })}
          </div>
        </Field>
        <Field label={t("pro.f.bio")} hint={t("pro.textRules")}>
          <textarea className={inputCls} rows={4} maxLength={600} value={form.bio} onChange={(e) => set({ bio: e.target.value })} />
        </Field>
      </div>

      <div className={`${cardCls} space-y-3 p-4`}>
        <h2 className="font-semibold">{t("pro.f.services")}</h2>
        {form.offers.map((o, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={i === 0 ? t("pro.f.serviceTitle") : ""}>
                <input className={inputCls} maxLength={80} value={o.title} onChange={(e) => set({ offers: form.offers.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
              </Field>
            </div>
            <div className="w-24 shrink-0">
              <Field label={i === 0 ? t("pro.f.servicePrice") : ""}>
                <input className={inputCls} inputMode="decimal" maxLength={8} value={o.price} onChange={(e) => set({ offers: form.offers.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)) })} />
              </Field>
            </div>
            <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => set({ offers: form.offers.filter((_, j) => j !== i) })}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {form.offers.length < 10 && (
          <Button size="sm" variant="outline" className="gap-1" onClick={() => set({ offers: [...form.offers, { title: "", price: "" }] })}>
            <Plus className="h-4 w-4" /> {t("pro.f.addService")}
          </Button>
        )}
      </div>

      {contactOn && (
        <div className={`${cardCls} space-y-3 p-4`}>
          <h2 className="font-semibold">{t("pro.f.contact")}</h2>
          <p className="text-xs text-muted-foreground">{t("pro.f.contactHint")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("pro.f.phone")}>
              <input className={inputCls} inputMode="tel" maxLength={24} placeholder="+213 …" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
            </Field>
            <Field label="WhatsApp">
              <input className={inputCls} inputMode="tel" maxLength={24} placeholder="+213 …" value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} />
            </Field>
          </div>
        </div>
      )}

      <label className="flex items-center gap-3 rounded-xl border p-3 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={form.listed} onChange={(e) => set({ listed: e.target.checked })} />
        {t("pro.f.listed")}
      </label>

      <ErrorNote message={err} />
      {saved && <p className="rounded-md bg-green-600/10 p-2 text-sm text-green-700 dark:text-green-400">{t("pro.me.saved")}</p>}
      <Button className="w-full" disabled={busy || !form.display_name.trim() || form.languages.length === 0} onClick={save}>
        {p ? t("pro.me.save") : t("pro.me.create")}
      </Button>

      {p && (
        <div className="space-y-2 pt-2">
          <Button variant="outline" className="w-full" onClick={() => router.push(`/services/pros/${p.pid}`)}>{t("pro.me.preview")}</Button>
          {confirmDel ? (
            <div className="space-y-2 rounded-xl border border-destructive/40 p-3">
              <p className="text-sm">{t("pro.me.deleteConfirm")}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setConfirmDel(false)}>{t("common.cancel")}</Button>
                <Button variant="destructive" disabled={busy} onClick={() => run(() => api("/api/pros/me", { method: "DELETE" }), () => (setConfirmDel(false), setF(null), d.reload()))}>{t("pro.me.delete")}</Button>
              </div>
            </div>
          ) : (
            <button type="button" className="w-full text-center text-xs text-destructive underline" onClick={() => setConfirmDel(true)}>{t("pro.me.delete")}</button>
          )}
        </div>
      )}
    </div>
  )
}

export default function ProMePage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 pb-24 pt-6">
        <RequireAuth>
          <Editor />
        </RequireAuth>
      </main>
      <BottomNav />
    </div>
  )
}
