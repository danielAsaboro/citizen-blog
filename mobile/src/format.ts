// Money and time, in one format everywhere.

// ₦4,500,000,000 (amounts are kept in kobo)
export function naira(kobo: number) {
  return '₦' + Math.round(kobo / 100).toLocaleString('en-NG')
}

// ₦4.5bn, ₦312.4m, ₦85,000
export function nairaShort(kobo: number) {
  const n = kobo / 100
  if (n >= 1e9) return `₦${trim(n / 1e9)}bn`
  if (n >= 1e6) return `₦${trim(n / 1e6)}m`
  return '₦' + Math.round(n).toLocaleString('en-NG')
}

function trim(n: number) {
  return n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, '')
}

export function ago(iso: string, now = Date.now()) {
  if (!iso || Number.isNaN(Date.parse(iso))) return ''
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  const d = Math.round(s / 86400)
  return d === 1 ? 'Yesterday' : `${d} days ago`
}

export function longDate(ymd: string) {
  return new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export const kindLabel = {
  contract: 'Contract',
  budget: 'Budget line',
  asset: 'Asset',
  expense: 'Expense',
  donation: 'Donation'
} as const

export function shortKey(hex: string) {
  return hex.slice(0, 4) + ' ' + hex.slice(4, 8)
}
