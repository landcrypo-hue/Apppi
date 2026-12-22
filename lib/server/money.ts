// Exact integer allocation (largest-remainder). The parts ALWAYS sum to `total`.
// BigInt avoids precision loss for large amounts x large weights.
export function allocate(total: number, weights: number[]): number[] {
  const W = weights.reduce((a, b) => a + b, 0)
  if (!Number.isInteger(total) || total < 0) throw new Error("total must be a non-negative integer")
  if (weights.some((w) => !Number.isInteger(w) || w < 0)) throw new Error("weights must be non-negative integers")
  if (W <= 0) throw new Error("sum of weights must be positive")

  const T = BigInt(total)
  const BW = BigInt(W)
  const base: number[] = []
  const rem: bigint[] = []
  let assigned = 0
  for (const w of weights) {
    const prod = T * BigInt(w)
    const q = prod / BW
    base.push(Number(q))
    rem.push(prod % BW)
    assigned += Number(q)
  }
  let left = total - assigned
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => (rem[b] > rem[a] ? 1 : rem[b] < rem[a] ? -1 : a - b))
  for (let k = 0; left > 0 && k < order.length; k++, left--) base[order[k]] += 1
  return base
}
