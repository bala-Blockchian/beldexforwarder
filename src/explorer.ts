import { getJson } from "./http"
import { parseAtomic } from "./amounts"
import type { Config } from "./config"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// returns the blockchain hight
export async function fetchDaemonTipHeight(config: Config): Promise<number> {
  // call to the info 
  const body = await getJson<unknown>(
    `${config.explorerBaseUrl}/api/networkinfo`,
    config.httpTimeoutMs,
  )
  if (!isRecord(body)) throw new Error("networkinfo: unexpected payload")
  const status = body.status
  if (typeof status === "string" && status.toUpperCase() !== "OK") {
    throw new Error(`networkinfo status: ${status}`)
  }
  const data = isRecord(body.data) ? body.data : body
  const height = data.height
  if (typeof height === "number" && Number.isFinite(height)) return height //return the hight
  if (typeof height === "string" && height.trim() !== "") { //if string convert to the number
    const n = Number(height)
    if (Number.isFinite(n)) return n
  }
  throw new Error("networkinfo: missing height")
}

// returns the fee for the tx with the explore endpoint
export async function fetchTransactionFee(
  config: Config,
  txHash: string,
): Promise<bigint> {

  const encoded = encodeURIComponent(txHash)
  const body = await getJson<unknown>(
    `${config.explorerBaseUrl}/api/transaction/${encoded}`,
    config.httpTimeoutMs,
  )
  if (!isRecord(body)) throw new Error(`transaction ${txHash}: unexpected payload`)
  const status = body.status
  if (typeof status === "string" && status.toUpperCase() !== "OK") {
    throw new Error(`transaction ${txHash} status: ${status}`)
  }
  const data = isRecord(body.data) ? body.data : body
  if (data.fee === undefined || data.fee === null) {
    throw new Error(`transaction ${txHash}: missing fee`)
  }
  return parseAtomic(data.fee)
}
