// done
function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required env: ${name}`)
  return value
}

function optionalPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`)
  }
  return parsed
}

// parsing the number
function optionalNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative number`)
  }
  return parsed
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "")
}

export interface Config {
  lwsUrl: string
  viewKey: string
  spendKey: string
  sweepAddress: string
  minForwardBdx: string
  feeBufferPct: number
  pollIntervalMs: number
  databaseUrl: string
  explorerBaseUrl: string
  nettype: string
  httpTimeoutMs: number
  gapWarnBlocks: number
}

// done
export function loadConfig(): Config {
  return {
    lwsUrl: stripSlash(required("LWS_URL")),

    viewKey: required("WALLET_VIEW_KEY").replace(/^0x/i, "").toLowerCase(),
    spendKey: required("WALLET_SPEND_KEY").replace(/^0x/i, "").toLowerCase(),
    sweepAddress: required("SWEEP_ADDRESS"),
    minForwardBdx: required("MIN_FORWARD_BDX"),

    feeBufferPct: optionalNumber("FEE_BUFFER_PCT", 2),
    pollIntervalMs: optionalPositiveInt("POLL_INTERVAL_MS", 30_000),

    databaseUrl: required("DATABASE_URL"),

    explorerBaseUrl: stripSlash(required("EXPLORER_BASE_URL")),

    nettype: (process.env.NETTYPE?.trim() || "MAINNET").toUpperCase(),

    httpTimeoutMs: optionalPositiveInt("HTTP_TIMEOUT_MS", 15_000),
    gapWarnBlocks: optionalPositiveInt("GAP_WARN_BLOCKS", 50), //great
  }
}
