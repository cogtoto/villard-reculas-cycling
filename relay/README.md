# velo-virtuel relay (Cloudflare Worker + Durable Object)

Replaces the local Node server (`server/index.js`, port 8787) when the game is hosted online.
The phone companion app and the game both connect to `wss://<relay>/room/<CODE>`; one Durable
Object per pairing code relays the frames (watts/cadence/HR -> telemetry, sim/ERG -> companion,
gear shifts -> game). Free-plan compatible (SQLite-backed Durable Object, WebSocket hibernation).

## Local test (no Cloudflare account)

    cd relay && npm install && npx wrangler dev --port 8788
    # build the game against it:
    VITE_RELAY_URL=http://localhost:8788 npm run build

## Go live

    npx wrangler login        # once, opens the Cloudflare login page
    npx wrangler deploy       # prints https://velo-virtuel-relay.<account>.workers.dev

Then build the game with `VITE_RELAY_URL=https://velo-virtuel-relay.<account>.workers.dev` and
host `dist/` on Cloudflare Pages; set the same URL in the companion app (Cloud relay).

## Pairing

The game asks the relay for a code (`POST /pair`, 8 characters, shown as `XXXX-XXXX`) and
remembers it. Type the same code once in the companion app. Unknown or malformed codes are
refused with a clear message (close codes 4404 / 4400). Unused codes are forgotten after ~6 months.
