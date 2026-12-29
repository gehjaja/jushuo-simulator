// Mulberry32 with independent streams for generation and local decisions.
export function randomStream(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function localSeed(seed: number, actor: number, localBatch: number, tick: number) {
  const stream = randomStream(
    seed ^ Math.imul(actor + 1, 11317) ^ Math.imul(localBatch + 1, 714137) ^ Math.imul(tick, 19349663),
  )
  return (stream() * 4294967296) >>> 0
}

export const round = (n: number) => Math.round(n * 10000) / 10000
export const unit = (n: number) => round(Math.max(0, Math.min(n, 1)))
