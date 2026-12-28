// done
import type { Config } from "./config"
import { fetchDaemonTipHeight } from "./explorer"
import { lwsGetAddressInfo, parseScannedHeight } from "./lws"
import { describeError } from "./http"

export async function logScanGap(
  config: Config,
  address: string,
  viewKey: string,
): Promise<void> {
  try {
    const [tip, info] = await Promise.all([
      fetchDaemonTipHeight(config),
      lwsGetAddressInfo(config, address, viewKey),
    ])

    const scanned = parseScannedHeight(info)
    if (scanned === null) {
      console.log(`[sync] tip=${tip} scanned=unknown gap=unknown`)
      return
    }

    const gap = tip - scanned
    console.log(`[sync] tip=${tip} scanned=${scanned} gap=${gap}`)
    if (gap > config.gapWarnBlocks) {
      console.warn(
        `[sync] WARNING: LWS is ${gap} blocks behind tip (threshold ${config.gapWarnBlocks})`,
      )
    }
  } catch (error) {
    console.error(`[sync] failed: ${describeError(error)}`)
  }
}
