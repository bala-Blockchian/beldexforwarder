# autobeldex

Bun auto-forwarder: monitors a Beldex wallet for pure inbound BDX and forwards them to a sweep address.

## Setup

```bash
bun install
cp .env.example .env
# fill DATABASE_URL, keys, sweep address, LWS + explorer URLs
bun run db:generate
bun run db:migrate
bun run start
```

## Env

| Variable | Default | Description |
|----------|---------|-------------|
| `LWS_URL` | required | LWS base URL |
| `WALLET_VIEW_KEY` | required | 64-hex private view key |
| `WALLET_SPEND_KEY` | required | 64-hex private spend key |
| `SWEEP_ADDRESS` | required | Destination address |
| `MIN_FORWARD_BDX` | required | Minimum forward amount (BDX) |
| `FEE_BUFFER_PCT` | `2` | Percent of received held back for fees |
| `POLL_INTERVAL_MS` | `30000` | Poll interval |
| `DATABASE_URL` | required | Postgres connection string |
| `EXPLORER_BASE_URL` | required | Beldex explorer base URL |
| `NETTYPE` | `MAINNET` | Network |
| `HTTP_TIMEOUT_MS` | `15000` | Per-request timeout |
| `GAP_WARN_BLOCKS` | `50` | Warn when LWS scanned height lags tip by more than this |

## Behavior

1. **Startup** — LWS `get_address_txs`, pure inbounds (`total_received > 0`, `total_sent == 0`) inserted into `forwards` (backlog, no send).
2. **Poll** — same filter; new hashes only. Explorer fee check, buffer must exceed fee, amount must meet minimum, then bridge send via Beldex Framework path.
3. **Success** — row with outbound hash. **Send failure** — no row (retry). **Skip** (min/buffer) — row with null outbound.
4. **Sync** — explorer tip vs LWS scanned height; warn if gap > 50 blocks.

API shapes and `async__send_funds` match `/Users/bala/beldexframework`.
