export const ATOMIC_PER_BDX = 1_000_000_000n

export function parseAtomic(value: unknown): bigint {
  if (typeof value === "bigint") {
    if (value < 0n) throw new Error(`Invalid atomic amount: ${value.toString()}`)
    return value
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid atomic amount: ${String(value)}`)
    }
    return BigInt(value)
  }
  if (typeof value === "string") {
    const clean = value.trim()
    if (!/^\d+$/.test(clean)) throw new Error(`Invalid atomic amount: ${clean}`)
    return BigInt(clean)
  }
  throw new Error(`Invalid atomic amount: ${String(value)}`)
}

export function formatAtomicToBdx(atomic: bigint): string {
  if (atomic < 0n) throw new Error("Atomic amount cannot be negative")
  const whole = atomic / ATOMIC_PER_BDX
  const fraction = atomic % ATOMIC_PER_BDX
  if (fraction === 0n) return whole.toString()
  return `${whole}.${fraction.toString().padStart(9, "0").replace(/0+$/, "")}`
}

// done
export function parseBdxToAtomic(value: string): bigint {
  const clean = value.trim()
  if (!/^\d+(\.\d+)?$/.test(clean)) {
    throw new Error(`Invalid BDX amount: ${value}`)
  }
  const [wholePart, fracPart = ""] = clean.split(".")
  if (fracPart.length > 9) {
    throw new Error(`BDX amount has more than 9 decimal places: ${value}`)
  }
  const whole = BigInt(wholePart || "0")
  const frac = BigInt(fracPart.padEnd(9, "0") || "0")
  return whole * ATOMIC_PER_BDX + frac
}

export function computeForwardAmount(
  receivedAtomic: bigint,
  feeBufferPct: number,
): { forwardAtomic: bigint; bufferAtomic: bigint } {

  if (receivedAtomic < 0n) throw new Error("received amount cannot be negative")
  if (!(feeBufferPct >= 0) || !Number.isFinite(feeBufferPct)) {
    throw new Error(`Invalid fee buffer percent: ${feeBufferPct}`)
  }
  
  // buffer = received * pct / 100, integer division floor
  const bufferAtomic = (receivedAtomic * BigInt(Math.floor(feeBufferPct * 1_000_000))) / 100_000_000n
  const forwardAtomic = receivedAtomic - bufferAtomic
  if (forwardAtomic < 0n) {
    throw new Error("Forward amount would be negative")
  }
  return { forwardAtomic, bufferAtomic }
}
