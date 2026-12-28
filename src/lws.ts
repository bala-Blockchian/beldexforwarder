import { postJson } from "./http"
import type { Config } from "./config"

export interface LwsAddressTx {
  id?: string | number
  hash?: string
  timestamp?: string
  total_received?: string | number
  total_sent?: string | number
  unlock_time?: string | number
  height?: string | number
  payment_id?: string
  coinbase?: boolean
  mempool?: boolean
  mixin?: string | number
}

export interface LwsAddressTxs {
  total_received?: string | number
  scanned_height?: string | number
  scanned_block_height?: string | number
  blockchain_height?: string | number
  transactions?: LwsAddressTx[]
  err_msg?: string
}

export interface LwsAddressInfo {
  scanned_height?: string | number
  scanned_block_height?: string | number
  blockchain_height?: string | number
  total_received?: string | number
  total_sent?: string | number
  locked_funds?: string | number
  [key: string]: unknown
}

// gets the [private view key and the address]
export async function lwsLogin(
  config: Config,
  address: string,
  viewKey: string,
): Promise<void> {
  await postJson(
    `${config.lwsUrl}/login`,
    {
      address,
      view_key: viewKey,
      create_account: true,
      generated_locally: true,
    },
    config.httpTimeoutMs, //from the config
  )
}

// returns the list of tx for the account
export async function lwsGetAddressTxs(
  config: Config,
  address: string,
  viewKey: string,
): Promise<LwsAddressTxs> {

  return postJson<LwsAddressTxs>(
    `${config.lwsUrl}/get_address_txs`,
    { address, view_key: viewKey }, //takes the private view key
    config.httpTimeoutMs,
  )
}

export async function lwsGetAddressInfo(
  config: Config,
  address: string,
  viewKey: string,
): Promise<LwsAddressInfo> {
  return postJson<LwsAddressInfo>(
    `${config.lwsUrl}/get_address_info`,
    { address, view_key: viewKey },
    config.httpTimeoutMs,
  )
}

// returns the scanned hight
export function parseScannedHeight(info: LwsAddressInfo): number | null {
  for (const key of ["scanned_height", "scanned_block_height"] as const) {
    const value = info[key]
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim() !== "") {
      const n = Number(value)
      if (Number.isFinite(n)) return n
    }
  }
  return null
}

function parseAtomicField(value: unknown, field: string, required: boolean): bigint {
  if (value === undefined || value === null || value === "") {
    if (required) throw new Error(`get_address_info missing ${field}`)
    return 0n
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid ${field}: ${String(value)}`)
    }
    return BigInt(value)
  }
  if (typeof value === "string") {
    const clean = value.trim()
    if (!/^\d+$/.test(clean)) throw new Error(`Invalid ${field}: ${clean}`)
    return BigInt(clean)
  }
  throw new Error(`Invalid ${field}: ${String(value)}`)
}

/** unlocked = total_received - total_sent - locked_funds (atomic) */
export function parseUnlockedBalance(info: LwsAddressInfo): bigint {
  // gets the total received, total send and the locked funds
  const totalReceived = parseAtomicField(info.total_received, "total_received", true)
  const totalSent = parseAtomicField(info.total_sent, "total_sent", false)
  const lockedFunds = parseAtomicField(info.locked_funds, "locked_funds", false)
  const unlocked = totalReceived - totalSent - lockedFunds
  
  return unlocked < 0n ? 0n : unlocked
}
