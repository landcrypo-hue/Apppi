export type Lang = "en" | "fr" | "ar"
export const LETTER_KINDS = ["unpaid_rent", "leave_notice", "residence_cert", "syndic_complaint"] as const
export type LetterKind = (typeof LETTER_KINDS)[number]

export interface LetterField { key: string; type: "text" | "date" | "area"; optional?: boolean }
// Fields asked in addition to the common ones (sender, recipient, city, date).
export const KIND_FIELDS: Record<LetterKind, LetterField[]> = {
  unpaid_rent: [{ key: "property", type: "text" }, { key: "period", type: "text" }, { key: "amount", type: "text" }, { key: "days", type: "text" }],
  leave_notice: [{ key: "property", type: "text" }, { key: "leaveDate", type: "date" }, { key: "months", type: "text" }],
  residence_cert: [{ key: "person", type: "text" }, { key: "idNumber", type: "text", optional: true }, { key: "since", type: "date" }, { key: "address", type: "text" }],
  syndic_complaint: [{ key: "residence", type: "text" }, { key: "unit", type: "text", optional: true }, { key: "subject", type: "text" }, { key: "details", type: "area" }],
}

export interface LetterData { [k: string]: string }
export interface LetterText { subject: string; paragraphs: string[]; closing: string }

const fmt = (d: string, lang: Lang) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d
  return new Date(d + "T00:00:00Z").toLocaleDateString(lang === "ar" ? "ar" : lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
}
const v = (x: string | undefined) => (x ?? "").trim()

export function composeLetter(kind: LetterKind, lang: Lang, f: LetterData): LetterText {
  const to = v(f.recipient)
  const me = v(f.sender)
  const hello = { en: `Dear ${to},`, fr: "Madame, Monsieur,", ar: `السيد(ة) ${to}،` }[lang]
  const closing = {
    en: "Yours sincerely,",
    fr: "Veuillez agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
    ar: "وتفضلوا بقبول فائق الاحترام والتقدير.",
  }[lang]
  const days = v(f.days) || "8"
  const months = v(f.months) || "3"
  switch (kind) {
    case "unpaid_rent":
      return {
        subject: { en: `Formal notice – unpaid rent (${v(f.period)})`, fr: `Mise en demeure – loyer impayé (${v(f.period)})`, ar: `إنذار – إيجار غير مؤدى (${v(f.period)})` }[lang],
        paragraphs: [
          hello,
          {
            en: `I am writing about the rent for ${v(f.property)}, period ${v(f.period)}. According to my records, the amount of ${v(f.amount)} has not been paid.`,
            fr: `Je me permets de vous écrire au sujet du loyer du bien situé ${v(f.property)}, période ${v(f.period)}. Selon mes relevés, la somme de ${v(f.amount)} n'a pas été réglée.`,
            ar: `أكتب إليكم بخصوص إيجار العقار ${v(f.property)} عن الفترة ${v(f.period)}. وحسب سجلاتي، فإن مبلغ ${v(f.amount)} لم يتم أداؤه.`,
          }[lang],
          {
            en: `I kindly ask you to pay this amount within ${days} days of receiving this letter. Otherwise I will have to consider the steps provided by the lease and applicable law.`,
            fr: `Je vous prie de bien vouloir régler cette somme dans un délai de ${days} jours à compter de la réception de la présente. À défaut, je me verrai contraint(e) d'envisager les suites prévues par le bail et par la loi.`,
            ar: `أرجو منكم أداء هذا المبلغ داخل أجل ${days} أيام من تاريخ التوصل بهذه الرسالة، وإلا سأضطر إلى اتخاذ الإجراءات التي ينص عليها عقد الكراء والقانون.`,
          }[lang],
          { en: "If you have already paid, please send me the proof of payment.", fr: "Si vous avez déjà payé, merci de m'en transmettre la preuve.", ar: "وإذا كنتم قد أديتم المبلغ، المرجو موافاتي بما يثبت ذلك." }[lang],
        ],
        closing,
      }
    case "leave_notice":
      return {
        subject: { en: `Notice to terminate the lease – ${v(f.property)}`, fr: `Préavis de départ – ${v(f.property)}`, ar: `إشعار بإنهاء عقد الكراء – ${v(f.property)}` }[lang],
        paragraphs: [
          hello,
          {
            en: `I hereby inform you that I am terminating the lease of ${v(f.property)} and will leave the premises on ${fmt(v(f.leaveDate), lang)}.`,
            fr: `Je vous informe par la présente de ma décision de mettre fin au bail du logement situé ${v(f.property)}. Je quitterai les lieux le ${fmt(v(f.leaveDate), lang)}.`,
            ar: `أخبركم بموجب هذه الرسالة بقراري إنهاء عقد كراء ${v(f.property)}، وسأغادر المحل بتاريخ ${fmt(v(f.leaveDate), lang)}.`,
          }[lang],
          {
            en: `This notice is given with a period of ${months} month(s), or the period stated in the lease. I will be available to carry out a joint inspection and return the keys.`,
            fr: `Ce préavis est donné avec un délai de ${months} mois, ou celui prévu par le contrat de bail. Je reste disponible pour effectuer l'état des lieux de sortie et vous remettre les clés.`,
            ar: `يُعطى هذا الإشعار بأجل ${months} أشهر، أو الأجل المنصوص عليه في عقد الكراء. وأنا رهن إشارتكم لإجراء معاينة الخروج وتسليم المفاتيح.`,
          }[lang],
          { en: "Please confirm receipt of this letter.", fr: "Je vous remercie de bien vouloir accuser réception de ce courrier.", ar: "المرجو تأكيد التوصل بهذه الرسالة." }[lang],
        ],
        closing,
      }
    case "residence_cert":
      return {
        subject: { en: "Certificate of accommodation", fr: "Attestation d'hébergement", ar: "شهادة سكنى" }[lang],
        paragraphs: [
          {
            en: `I, the undersigned ${me}, residing at ${v(f.address)}, certify that ${v(f.person)}${v(f.idNumber) ? ` (ID: ${v(f.idNumber)})` : ""} has been living at my address since ${fmt(v(f.since), lang)}.`,
            fr: `Je soussigné(e) ${me}, demeurant ${v(f.address)}, atteste sur l'honneur héberger ${v(f.person)}${v(f.idNumber) ? ` (pièce d'identité n° ${v(f.idNumber)})` : ""} à mon domicile depuis le ${fmt(v(f.since), lang)}.`,
            ar: `أنا الموقع أسفله ${me}، الساكن بـ ${v(f.address)}، أشهد على الشرف أن ${v(f.person)}${v(f.idNumber) ? ` (بطاقة التعريف رقم ${v(f.idNumber)})` : ""} يقيم بمنزلي منذ ${fmt(v(f.since), lang)}.`,
          }[lang],
          { en: "This statement is made to serve and be used as needed.", fr: "La présente attestation est établie pour servir et valoir ce que de droit.", ar: "حررت هذه الشهادة لتسلم للمعني بالأمر قصد الإدلاء بها عند الحاجة." }[lang],
        ],
        closing: "",
      }
    case "syndic_complaint":
      return {
        subject: { en: `Request – ${v(f.subject)}`, fr: `Réclamation – ${v(f.subject)}`, ar: `طلب/شكاية – ${v(f.subject)}` }[lang],
        paragraphs: [
          hello,
          {
            en: `I am a resident of ${v(f.residence)}${v(f.unit) ? `, unit ${v(f.unit)}` : ""}. I am writing about the following matter: ${v(f.subject)}.`,
            fr: `Je suis résident(e) de ${v(f.residence)}${v(f.unit) ? `, lot ${v(f.unit)}` : ""}. Je vous écris au sujet de : ${v(f.subject)}.`,
            ar: `أنا ساكن(ة) بإقامة ${v(f.residence)}${v(f.unit) ? `، الشقة/المحل ${v(f.unit)}` : ""}. أكتب إليكم بخصوص: ${v(f.subject)}.`,
          }[lang],
          v(f.details),
          { en: "I would be grateful if you could look into this and let me know the actions planned.", fr: "Je vous remercie de bien vouloir examiner cette situation et de m'indiquer les suites qui y seront données.", ar: "أرجو منكم دراسة الموضوع وإخباري بالإجراءات المزمع اتخاذها." }[lang],
        ].filter(Boolean),
        closing,
      }
  }
}

export function requiredMissing(kind: LetterKind, f: LetterData): string[] {
  const common = ["sender", "city", "date"]
  if (kind !== "residence_cert") common.push("recipient")
  const keys = [...common, ...KIND_FIELDS[kind].filter((x) => !x.optional).map((x) => x.key)]
  return keys.filter((k) => !v(f[k]))
}
export { fmt as formatLetterDate }
