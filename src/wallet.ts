// done
const HEX_64 = /^[0-9a-f]{64}$/
const NETTYPE_NAMES = ["MAINNET", "TESTNET", "DEVNET", "FAKECHAIN", "UNDEFINED"] as const

export interface WalletMaterial {
  address: string
  secSpendKey: string
  secViewKey: string
  pubSpendKey: string
  nettype: number
}

function normalizeHex64(value: string, label: string): string {
  const normalized = value.trim().replace(/^0x/i, "").toLowerCase()
  if (!HEX_64.test(normalized)) {
    throw new Error(`${label} must be exactly 64 hexadecimal characters`)
  }
  return normalized
}

export function resolveNettype(value: string | number): number {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || value >= NETTYPE_NAMES.length) {
      throw new Error(`Unsupported nettype: ${value}`)
    }
    return value
  }
  const name = String(value).trim().toUpperCase()
  const index = NETTYPE_NAMES.indexOf(name as (typeof NETTYPE_NAMES)[number])
  if (index === -1) {
    throw new Error(`Unsupported nettype: ${value}. Expected one of ${NETTYPE_NAMES.join(", ")}`)
  }
  return index
}

type Bridge = {
  // function from the bridge
  address_and_keys_from_seed: (
    seed: string,
    nettype: number,
  ) => {
    address_string: string
    sec_viewKey_string: string
    sec_spendKey_string: string
    pub_spendKey_string: string
  }
  async__send_funds: (params: Record<string, unknown>) => void
}

let bridgePromise: Promise<Bridge> | null = null

// returns the bridge
export async function getBridge(): Promise<Bridge> {
  if (bridgePromise === null) {
    /* @ts-expect-error - @bdxi/beldex-app-bridge ships no type definitions */
    const loadBridge = (await import("@bdxi/beldex-app-bridge")).default as (
      options: object,
    ) => Promise<Bridge>
    bridgePromise = loadBridge({}).catch((error: unknown) => {
      bridgePromise = null
      throw error
    })
  }
  return bridgePromise
}

// done
export async function deriveWallet(
  spendKey: string,
  expectedViewKey: string,
  nettypeName: string,
): Promise<WalletMaterial> {

  const secSpendKey = normalizeHex64(spendKey, "WALLET_SPEND_KEY")
  const expectedView = normalizeHex64(expectedViewKey, "WALLET_VIEW_KEY")
  const nettype = resolveNettype(nettypeName)

  const bridge = await getBridge()
  const derived = bridge.address_and_keys_from_seed(secSpendKey, nettype) //pass the private spend key and the network type 

  // get the responce from the address_and_keys_from_seed
  const address = derived.address_string?.trim()
  const secViewKey = normalizeHex64(derived.sec_viewKey_string ?? "", "derived view key")
  const secSpendKeyDerived = normalizeHex64(
    derived.sec_spendKey_string ?? "",
    "derived spend key",
  )
  const pubSpendKey = normalizeHex64(derived.pub_spendKey_string ?? "", "derived pub spend key")

  if (!address) throw new Error("Bridge returned empty address")
    // check if the derived private view key matchs the config private view key
  if (secViewKey !== expectedView) {
    throw new Error("WALLET_VIEW_KEY does not match the view key derived from WALLET_SPEND_KEY")
  }

  return {
    address,
    secSpendKey: secSpendKeyDerived,
    secViewKey,
    pubSpendKey,
    nettype,
  }
}
