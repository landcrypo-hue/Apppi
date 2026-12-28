import { HttpError } from "@/lib/server/errors"

// Rule-based control of the texts people can read in the directory (no AI, works the same in French, English and Arabic).
// Public texts may not carry contact details (those are shared only after a request is accepted) nor push people to pay outside the app.

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹"

export function normalizeText(input: string): string {
  let s = input.normalize("NFKD").toLowerCase()
  s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
  s = s.replace(/[\u064b-\u065f\u0670\u0640]/g, "") // Arabic marks and tatweel
  s = s.replace(/[\u0300-\u036f]/g, "") // Latin accents
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
  s = s.replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  return s
}

const WALLET_RE = /\bg[a-z2-7]{55}\b/
const EMAIL_RE = /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9.-]+\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,}/
const LINK_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|me|co|app|dev|info|biz|xyz|ma|dz|tn|fr|eu|ru|sa|ae|eg|ly)\b)/
const HANDLE_RE = /(?:^|\s)@[a-z0-9_.]{3,}/

// Words and phrases (matched as whole words after normalisation).
const CONTACT_WORDS = [
  "whatsapp", "watsap", "whatsap", "telegram", "viber", "messenger", "instagram", "facebook", "snapchat", "tiktok", "wechat", "skype",
  "واتساب", "واتس", "تيليجرام", "تلغرام", "فايبر", "انستغرام", "انستاجرام", "فيسبوك", "فيس بوك", "سناب", "تيك توك",
]
const OUTSIDE_PHRASES = [
  "hors application", "hors de l application", "hors appli", "en dehors de l application", "paiement direct", "payer en direct", "paye en main", "en main propre", "de la main a la main", "virement", "paypal", "western union", "cash", "especes",
  "outside the app", "outside of the app", "off the app", "off app", "pay directly", "direct payment", "bank transfer", "cash only", "pay me directly", "outside pi",
  "خارج التطبيق", "خارج المنصه", "دفع مباشر", "الدفع مباشره", "تحويل بنكي", "نقدا", "كاش",
]
const BAD_WORDS = [
  // insults and sexual content
  "putain", "merde", "connard", "connasse", "salope", "encule", "enculer", "nique", "niquer", "pute", "batard", "pd", "fdp", "ntm",
  "fuck", "shit", "bitch", "asshole", "bastard", "porn", "porno", "sex", "sexe", "escort", "prostitution", "prostituee", "nude", "nudes",
  "شرموطه", "منيوك", "قحبه", "عاهره", "ابن الكلب", "كس امك", "نيك", "سكس", "اباحي", "دعاره", "عاهرات",
  // illegal goods and services
  "cocaine", "heroine", "heroin", "cannabis", "haschich", "hashish", "drogue", "drogues", "stupefiant", "stupefiants", "firearm", "firearms", "arme a feu", "armes a feu", "faux papiers", "faux documents", "fausse piece", "faux passeport", "fake id", "fake passport", "forged", "counterfeit", "contrefacon",
  "كوكايين", "هيروين", "مخدرات", "حشيش", "سلاح ناري", "اسلحه", "اوراق مزوره", "وثائق مزوره", "جواز مزور", "تزوير",
]

function tokens(norm: string): string[] {
  return norm.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean)
}

function containsPhrase(norm: string, phrase: string): boolean {
  const p = phrase.trim()
  const padded = " " + tokens(norm).join(" ") + " "
  return padded.includes(" " + tokens(p).join(" ") + " ")
}

function digitRun(norm: string): boolean {
  // 7+ digits in a row, ignoring spaces, dots, dashes and parentheses between digits: looks like a phone number.
  const m = norm.match(/\+?\d[\d\s().-]{5,}\d/g) ?? []
  return m.some((x) => x.replace(/\D/g, "").length >= 7)
}

export type TextProblem = "contact" | "outside" | "forbidden"

export function textProblem(input: string): TextProblem | null {
  const norm = normalizeText(input)
  const compact = norm.replace(/\s+/g, "")
  if (WALLET_RE.test(compact) || EMAIL_RE.test(norm) || LINK_RE.test(norm) || HANDLE_RE.test(" " + norm) || digitRun(norm)) return "contact"
  if (CONTACT_WORDS.some((w) => containsPhrase(norm, normalizeText(w)))) return "contact"
  if (OUTSIDE_PHRASES.some((w) => containsPhrase(norm, normalizeText(w)))) return "outside"
  if (BAD_WORDS.some((w) => containsPhrase(norm, normalizeText(w)))) return "forbidden"
  return null
}

export const TEXT_ERRORS: Record<TextProblem, string> = {
  contact: "Text cannot contain phone numbers, links, e-mails, wallet addresses or social accounts",
  outside: "Text cannot ask for payment or contact outside the app",
  forbidden: "Text contains words that are not allowed",
}

export function assertCleanText(input: string | null | undefined): void {
  if (!input) return
  const p = textProblem(input)
  if (p) throw new HttpError(400, TEXT_ERRORS[p])
}
