export type MsgLang = "fr" | "en" | "ar"

// Courteous rent reminder the landlord can edit and send from their own WhatsApp / SMS.
export function rentReminderText(lang: MsgLang, v: { tenant: string; n: number; amount: string }): string {
  if (lang === "fr")
    return `Bonjour ${v.tenant},\n\nJe me permets de vous rappeler que le loyer n'a pas encore été réglé : ${v.n} mois en attente, soit ${v.amount} au total.\n\nMerci de bien vouloir régulariser dès que possible, ou de me contacter en cas de difficulté.\n\nCordialement`
  if (lang === "ar")
    return `السلام عليكم ${v.tenant}،\n\nأذكّركم بلطف بأن الكراء لم يُؤدَّ بعد: ${v.n} شهر/أشهر متأخرة، بمبلغ إجمالي ${v.amount}.\n\nيرجى التسوية في أقرب وقت، أو التواصل معي إن وُجدت أي صعوبة.\n\nمع خالص التحية`
  return `Hello ${v.tenant},\n\nThis is a friendly reminder that the rent has not been paid yet: ${v.n} month(s) outstanding, ${v.amount} in total.\n\nPlease settle it as soon as possible, or get in touch if you have any difficulty.\n\nKind regards`
}

// Calling codes used to complete a local number (e.g. 0700111330) from the lease currency. Other currencies: no guess.
const CC_BY_CURRENCY: Record<string, string> = { MAD: "212", DZD: "213", TND: "216", EGP: "20", SAR: "966", AED: "971" }

// International digits for wa.me, or "" when the number is local and the country can't be known.
export function intlDigits(phone: string | null | undefined, cur?: string | null): string {
  const p = (phone ?? "").trim()
  const digits = p.replace(/[^0-9]/g, "")
  let intl = ""
  if (p.startsWith("+")) intl = digits
  else if (p.startsWith("00")) intl = digits.slice(2)
  else if (digits.startsWith("0") && CC_BY_CURRENCY[String(cur ?? "").toUpperCase()]) intl = CC_BY_CURRENCY[String(cur).toUpperCase()] + digits.slice(1)
  return intl.length >= 8 ? intl : ""
}

// wa.me needs an international number; without one WhatsApp opens its contact picker instead.
export function whatsappUrl(phone: string | null | undefined, text: string, cur?: string | null): string {
  return `https://wa.me/${intlDigits(phone, cur)}${text ? `?text=${encodeURIComponent(text)}` : ""}`
}

export function smsUrl(phone: string | null | undefined, text: string): string {
  const p = (phone ?? "").replace(/[^0-9+]/g, "")
  return `sms:${p}?body=${encodeURIComponent(text)}`
}
