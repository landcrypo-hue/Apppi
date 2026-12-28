"use client"

// Original hand-drawn illustrations for each service. Colors come from CSS variables (see globals.css) so dark mode works.
const ART = {
  dossiers: `<path d="M10 24a4 4 0 0 1 4-4h14l6 6h32a4 4 0 0 1 4 4v34a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z" class="fp"/><rect x="20" y="14" width="34" height="38" rx="3" class="fw" transform="rotate(-6 37 33)"/><rect x="24" y="22" width="36" height="40" rx="3" class="fw"/><path d="M31 32h22M31 40h22M31 48h13"/><path d="M10 34h60v28a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z" class="fp"/><circle cx="62" cy="58" r="8" class="fg"/><path d="m58.5 58 2.5 2.5 4.5-5"/>`,
  lettres: `<rect x="8" y="26" width="64" height="40" rx="5" class="fp"/><path d="m8 30 32 22 32-22"/><rect x="20" y="10" width="40" height="36" rx="3" class="fw"/><path d="M27 19h26M27 26h26M27 33h14"/><circle cx="60" cy="56" r="9" class="fg"/><path d="m56 56 3 3 5-6"/>`,
  scanner: `<path d="M12 28V14a2 2 0 0 1 2-2h14M52 12h14a2 2 0 0 1 2 2v14M68 52v14a2 2 0 0 1-2 2H52M28 68H14a2 2 0 0 1-2-2V52"/><rect x="22" y="20" width="36" height="42" rx="3" class="fw"/><path d="M29 30h22M29 38h22M29 54h12"/><path d="M8 44h64" class="sg" stroke-width="3.4"/><path d="M8 47h64" class="sg" stroke-opacity=".35" stroke-width="6"/>`,
  coffre: `<rect x="10" y="14" width="60" height="52" rx="6" class="fp"/><rect x="17" y="21" width="46" height="38" rx="3" class="fw"/><circle cx="40" cy="40" r="11" class="fp"/><circle cx="40" cy="40" r="3" class="fi"/><path d="M40 29v4M40 47v4M29 40h4M47 40h4"/><path d="M18 66v6M62 66v6"/><circle cx="56" cy="22" r="2" class="fg" stroke="none"/>`,
  syndic: `<rect x="16" y="16" width="34" height="52" rx="3" class="fp"/><rect x="50" y="34" width="18" height="34" rx="3" class="fw"/><path d="M23 26h6M37 26h6M23 36h6M37 36h6M23 46h6M37 46h6M56 42h6M56 52h6"/><path d="M28 68V58h10v10"/><path d="M33 16V8l12 4-12 4" class="fg"/><path d="M8 68h64"/>`,
  locations: `<path d="M10 38 40 12l30 26" /><path d="M16 34v34h48V34" class="fp"/><rect x="33" y="46" width="14" height="22" rx="2" class="fw"/><rect x="21" y="40" width="9" height="9" rx="1" class="fw"/><circle cx="62" cy="52" r="7" class="fg"/><path d="m67 57 8 8m-3-3 3-3"/><circle cx="62" cy="52" r="1.6" class="fi" stroke="none"/>`,
  paiements: `<circle cx="36" cy="42" r="24" class="fp"/><circle cx="36" cy="42" r="17" class="fw"/><path d="M27 35h18M31 35v14M40 35v14" stroke-width="3"/><rect x="46" y="14" width="26" height="18" rx="4" class="fg" transform="rotate(10 59 23)"/><path d="m55 22 5 2 5-2" transform="rotate(10 59 23)"/>`,
  support: `<path d="M12 44a28 28 0 0 1 56 0" /><rect x="8" y="42" width="12" height="18" rx="5" class="fp"/><rect x="60" y="42" width="12" height="18" rx="5" class="fp"/><path d="M66 60c0 8-8 10-18 10" /><rect x="40" y="66" width="10" height="8" rx="3" class="fg"/><circle cx="40" cy="38" r="9" class="fw"/><path d="M37 37a3 3 0 1 1 3 3v2"/><circle cx="40" cy="46" r=".6" class="fi"/>`,
  pros: `<circle cx="30" cy="26" r="11" class="fw"/><path d="M10 66c0-12 9-20 20-20s20 8 20 20Z" class="fp"/><circle cx="55" cy="32" r="9" class="fw"/><path d="M42 66c1-9 7-15 14-15s14 6 14 15Z" class="fp"/><path d="m58 12 4 4 8-9" stroke-width="3"/>`,
} as const

export type ArtKey = keyof typeof ART

export function ServiceArt({ name, size = 76, className = "" }: { name: ArtKey; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      width={size}
      height={size}
      className={`art-svg ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ART[name] }}
    />
  )
}
