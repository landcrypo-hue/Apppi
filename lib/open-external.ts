// Opens a link in the phone's own browser/app (Pi Browser cannot open WhatsApp links itself).
export function openExternal(url: string): void {
  const pi = (typeof window !== "undefined" ? (window as any).Pi : undefined)
  if (pi && typeof pi.openUrlInSystemBrowser === "function") pi.openUrlInSystemBrowser(url)
  else window.open(url, "_blank", "noopener")
}
