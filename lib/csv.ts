// CSV for Excel (French/Arabic locales expect ";" and a UTF-8 BOM). Cells starting with = + - @ are neutralised.
export interface CsvColumn { key: string; label: string; money?: boolean }

function cell(v: unknown, money: boolean): string {
  if (v === null || v === undefined) return ""
  let s = money && typeof v === "number" ? (v / 100).toFixed(2).replace(".", ",") : String(v)
  if (!money && /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Array<Record<string, unknown>>, cols: CsvColumn[]): Uint8Array {
  const lines = [cols.map((c) => cell(c.label, false)).join(";")]
  for (const r of rows) lines.push(cols.map((c) => cell(r[c.key], !!c.money)).join(";"))
  return new TextEncoder().encode("\uFEFF" + lines.join("\r\n") + "\r\n")
}
