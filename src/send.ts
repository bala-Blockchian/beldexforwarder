import { postJson, describeError } from "./http"
import { formatAtomicToBdx } from "./amounts"
import { getBridge, type WalletMaterial } from "./wallet"
import type { Config } from "./config"

export interface SendResult {
  txHash: string
  usedFee: string | number
  totalSent: string | number
  raw: Record<string, unknown>
}

export async function sendBdx(options: {
  config: Config
  wallet: WalletMaterial
  toAddress: string
  amountAtomic: bigint
}): Promise<SendResult> {
  const { config, wallet, toAddress, amountAtomic } = options

  const amountBdx = formatAtomicToBdx(amountAtomic)
  const bridge = await getBridge()

  await postJson(
    `${config.lwsUrl}/login`,
    {
      address: wallet.address,
      view_key: wallet.secViewKey,
      create_account: true,
      generated_locally: true,
    },
    config.httpTimeoutMs,
  ).catch((error: unknown) => {
    console.error(`LWS login warning: ${describeError(error)}`)
  })

  // lws call back
  const lwsProxy =
    (endpoint: string) => (params: unknown, cb: (err: string | null, res?: unknown) => void) => {
      postJson(`${config.lwsUrl}${endpoint}`, params, config.httpTimeoutMs)
        .then((res) => cb(null, res))
        .catch((error: unknown) => cb(describeError(error)))
    }

  const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error instanceof Error ? error : new Error(String(error)))
    }
    const ok = (payload: Record<string, unknown>) => {
      if (settled) return
      settled = true
      resolve(payload)
    }

    try {
      bridge.async__send_funds({
        fromWallet_didFailToInitialize: false,
        fromWallet_didFailToBoot: false,
        fromWallet_needsImport: false,
        requireAuthentication: false,
        isRegister: false,
        registration_string: undefined,
        // to and the amount from the input param 
        destinations: [{ to_address: toAddress, send_amount: amountBdx }],
        hasPickedAContact: false,
        resolvedAddress_fieldIsVisible: false,
        manuallyEnteredPaymentID_fieldIsVisible: false,
        resolvedPaymentID_fieldIsVisible: false,
        is_sweeping: false,
        // wallet details
        from_address_string: wallet.address,
        sec_viewKey_string: wallet.secViewKey,
        sec_spendKey_string: wallet.secSpendKey,
        pub_spendKey_string: wallet.pubSpendKey,

        priority: 5,
        nettype: wallet.nettype,

        get_unspent_outs_fn: lwsProxy("/get_unspent_outs"),
        get_random_outs_fn: lwsProxy("/get_random_outs"),
        submit_raw_tx_fn: lwsProxy("/submit_raw_tx"),

        status_update_fn: (params: unknown) => {
          console.error(`send status: ${JSON.stringify(params)}`)
        },
        willBeginSending_fn: () => {
          console.error("submitting transaction...")
        },
        canceled_fn: () => {
          fail(new Error("The transaction was canceled"))
        },
        authenticate_fn: (cb: (didPass: boolean) => void) => {
          cb(true)
        },
        error_fn: (params: unknown) => {
          const payload = (params ?? {}) as Record<string, unknown>
          const message =
            (typeof payload.err_msg === "string" && payload.err_msg) ||
            (typeof payload.message === "string" && payload.message) ||
            "Transaction failed"
          fail(new Error(`${message} | detail=${JSON.stringify(payload)}`))
        },
        
        success_fn: (params: unknown) => {
          ok((params ?? {}) as Record<string, unknown>)
        },
      })
    } catch (error) {
      fail(error)
    }
  })

  const txHash = String(result.tx_hash ?? result.transactionHash ?? "").trim()
  if (!txHash) {
    throw new Error(`Send succeeded but no tx_hash in result: ${JSON.stringify(result)}`)
  }

  return {
    txHash,
    usedFee: (result.used_fee ?? result.fee ?? "") as string | number,
    totalSent: (result.total_sent ?? "") as string | number,
    raw: result,
  }
}
