// done
import { loadConfig } from "./config"
import { prisma, hasInboundHash, insertForward, insertBacklog } from "./db"
import {
  lwsLogin,
  lwsGetAddressTxs,
  lwsGetAddressInfo,
  parseUnlockedBalance,
  type LwsAddressTx,
} from "./lws"
import { fetchTransactionFee } from "./explorer"
import { deriveWallet } from "./wallet"
import { sendBdx } from "./send"
import { logScanGap } from "./sync"
import {
  parseAtomic,
  parseBdxToAtomic,
  computeForwardAmount,
  formatAtomicToBdx,
} from "./amounts"
import { describeError } from "./http"

function parseTxTimestamp(value: string | undefined): Date {
  if (!value) return new Date()
  const asNumber = Number(value)
  if (Number.isFinite(asNumber) && asNumber > 0) {
    // LWS often returns unix seconds
    const ms = asNumber < 1_000_000_000_000 ? asNumber * 1000 : asNumber
    return new Date(ms)
  }
  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) return parsed
  return new Date()
}

// done
function pureInbounds(txs: LwsAddressTx[]): Array<{
  hash: string
  receivedAtomic: bigint
  timestamp: Date
}> {

  const out: Array<{ hash: string; receivedAtomic: bigint; timestamp: Date }> = []

  for (const tx of txs) {
    if (!tx.hash) continue

    let received: bigint
    let sent: bigint
    try {
      received = parseAtomic(tx.total_received ?? 0)
      sent = parseAtomic(tx.total_sent ?? 0)
    } catch {
      continue
    }
    if (received > 0n && sent === 0n) {
      out.push({
        hash: tx.hash,
        receivedAtomic: received,
        timestamp: parseTxTimestamp(tx.timestamp),
      })
    }
  }
  return out
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function seedBacklog(
  address: string,
  viewKey: string,
  config: ReturnType<typeof loadConfig>,
): Promise<void> {
  // get all the tx for the account
  const txs = await lwsGetAddressTxs(config, address, viewKey)
  const inbounds = pureInbounds(txs.transactions ?? []) //get the receive tx 
  // push the data to the db
  const count = await insertBacklog(
    inbounds.map((tx) => ({
      timestamp: tx.timestamp,
      inboundHash: tx.hash,
      amount: tx.receivedAtomic.toString(),
    })),
  )
  console.log(`[startup] seeded ${count} historical inbound(s) into forwards (${inbounds.length} found)`)
}

async function processNewInbounds(
  address: string,
  viewKey: string,
  wallet: Awaited<ReturnType<typeof deriveWallet>>,
  config: ReturnType<typeof loadConfig>,
  minForwardAtomic: bigint,
): Promise<void> {
  // get the tx and the received tx
  const txs = await lwsGetAddressTxs(config, address, viewKey)
  const inbounds = pureInbounds(txs.transactions ?? [])

  for (const inbound of inbounds) {
    if (await hasInboundHash(inbound.hash)) continue
    console.log(
      `[poll] new inbound ${inbound.hash} received=${formatAtomicToBdx(inbound.receivedAtomic)} BDX`,
    )
    // gets the tx fee
    let feeAtomic: bigint
    try {
      feeAtomic = await fetchTransactionFee(config, inbound.hash)
    } catch (error) {
      console.error(`[poll] fee fetch failed for ${inbound.hash}: ${describeError(error)}`)
      continue
    }

    // get the amount to be tranfered after the buffer is reduced
    const { forwardAtomic, bufferAtomic } = computeForwardAmount(
      inbound.receivedAtomic, //for the reveiced amount 2 percent
      config.feeBufferPct,
    )
    
    // if the tx fee fails
    if (!(bufferAtomic > feeAtomic)) {
      console.log(
        `[poll] skip ${inbound.hash}: buffer ${bufferAtomic} <= fee ${feeAtomic}`,
      )
      // add it to the db 
      await insertForward({
        timestamp: inbound.timestamp,
        inboundHash: inbound.hash,
        outboundHash: null,
        amount: forwardAtomic.toString(),
      })

      continue
    }
    // if the amount fails
    if (forwardAtomic < minForwardAtomic) {
      console.log(
        `[poll] skip ${inbound.hash}: forward ${formatAtomicToBdx(forwardAtomic)} BDX below min ${config.minForwardBdx} BDX`,
      )
      await insertForward({
        timestamp: inbound.timestamp,
        inboundHash: inbound.hash,
        outboundHash: null,
        amount: forwardAtomic.toString(),
      })
      continue
    }

    // get the required amount which is the sum of forwardAtomic(after the 2 pecent removal) and the fee from the inbound tx 
    const requiredAtomic = forwardAtomic + feeAtomic
    let unlockedAtomic: bigint
    try {
      // pass the address and the private view key
      const info = await lwsGetAddressInfo(config, address, viewKey)
      unlockedAtomic = parseUnlockedBalance(info) 
      console.log("the unlock bdx amount is ", unlockedAtomic);
    } catch (error) {
      console.error(
        `[poll] unlocked balance check failed for ${inbound.hash}: ${describeError(error)}`,
      )
      continue
    }

    if (unlockedAtomic < requiredAtomic) {
      console.log(
        `[poll] skipped due to insufficient unlocked balance inbound=${inbound.hash} unlocked=${formatAtomicToBdx(unlockedAtomic)} BDX required=${formatAtomicToBdx(requiredAtomic)} BDX (forward+fee)`,
      )
      // not adding to the db
      continue
    }

    try {
      console.log(
        `[poll] forwarding ${formatAtomicToBdx(forwardAtomic)} BDX → ${config.sweepAddress}`,
      )
      const result = await sendBdx({
        config,
        wallet,
        toAddress: config.sweepAddress,
        amountAtomic: forwardAtomic,
      })
      await insertForward({
        timestamp: inbound.timestamp,
        inboundHash: inbound.hash,
        outboundHash: result.txHash,
        amount: forwardAtomic.toString(),
      })
      console.log(`[poll] forwarded ${inbound.hash} → outbound ${result.txHash}`)
    } catch (error) {
      console.error(`[poll] send failed for ${inbound.hash}: ${describeError(error)}`)
    }
  }
}

async function main(): Promise<void> {
  const config = loadConfig()
  // conver the min forward beldex to be automic
  const minForwardAtomic = parseBdxToAtomic(config.minForwardBdx)
  console.log("[startup] deriving wallet…")

  // get the wallet details
  const wallet = await deriveWallet(config.spendKey, config.viewKey, config.nettype)
  console.log(`[startup] watching ${wallet.address}`)
  console.log(`[startup] sweep → ${config.sweepAddress}`) //from the config 
  console.log(
    `[startup] min=${config.minForwardBdx} BDX buffer=${config.feeBufferPct}% poll=${config.pollIntervalMs}ms`,
  )

  try {
    // login to the lws with the user wallet config
    await lwsLogin(config, wallet.address, wallet.secViewKey) //private view key
    console.log("[startup] LWS login ok")
  } catch (error) {
    console.error(`[startup] LWS login warning: ${describeError(error)}`)
  }
  // gets the list of tx, get the receive tx  and push it to the db
  await seedBacklog(wallet.address, wallet.secViewKey, config)

  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    console.log("[shutdown] stopping…")
  }

  process.on("SIGINT", stop)
  process.on("SIGTERM", stop)
  // loop
  while (!stopping) {
    try {

      await logScanGap(config, wallet.address, wallet.secViewKey)
      // finds the receive tx and make the tranfer 
      await processNewInbounds(
        wallet.address,
        wallet.secViewKey,
        wallet, //to get the private spend key
        config,
        minForwardAtomic,
      )
    } catch (error) {
      console.error(`[poll] cycle error: ${describeError(error)}`)
    }

    if (stopping) break
    await sleep(config.pollIntervalMs) //every 30s
  }

  await prisma.$disconnect()
  console.log("[shutdown] done")
}

main().catch(async (error: unknown) => {
  console.error(describeError(error))
  await prisma.$disconnect().catch(() => undefined)
  process.exit(1)
})
