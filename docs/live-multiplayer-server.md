# Live public multiplayer handoff

## Prepared here

`multiplayer/server.ts` is a persistent Bun + WebSocket service. It is separate from Lovable's stateless web hosting; publishing the website does not launch it. Existing Practice and private Custom Match remain intact.

The server owns a 50 Hz fixed-step simulation, circular boundary, food collection, power-ups, boost consumption, deaths, kills, scores, and bot decisions. Clients send only heading, boost, sequence numbers and lifecycle requests. Snapshots run at 10 Hz with head trails and food deltas; full recovery keyframes arrive every two seconds. Human and bot identities are explicit. The public scoreboard shows the top three.

Queues start at two real players or after three seconds; thirteen total participants are targeted, with at most twelve humans. Half the bots get a modest strategy improvement, and bot body lengths include standard, big and bigger sizes. Bots yield to real joins. Disconnect grace is fifteen seconds; abandoned arenas expire after thirty seconds. EASY/NORMAL/HARD bots share player movement limits with imperfect reactions.

## Local verification

From the project root run `bun run multiplayer/server.ts`. Set `VITE_MULTIPLAYER_URL=ws://localhost:9090/play` for local web development. The live server accepts `http://localhost:8080` by default only outside production. Do not expose the local server publicly.

## Host and connect

1. Use a persistent container host supporting WebSocket upgrades, one instance initially, and a mounted persistent `/data` volume. Build from the project root with `docker build -f multiplayer/Dockerfile -t snakearena-live .`.
2. Set `NODE_ENV=production`, `PORT=9090`, `DATA_DIR=/data`, and `ALLOWED_ORIGINS` to the exact website origins, comma-separated. Include the preview origin only when needed. Never use a wildcard.
3. Generate a private random `RESULT_SIGNING_KEY` (at least 32 characters) in the host's secret manager. Keep it stable across restarts. Do not use or expose any Cloud database private key in the browser.
4. Put TLS termination in front of the service, forward WebSocket upgrades, and allow idle connections longer than 30 seconds. Readiness endpoint: `/health`. Configure connection/upgrade limits at the proxy, since mobile carrier NATs share addresses.
5. Configure the web app's public `VITE_MULTIPLAYER_URL` with the actual `wss://…/play` address and update the website. If the address is missing or the server cannot be reached, Play Online starts the existing local AI game automatically; a hosted server is required for real players to join that same live match.
6. Test two separate profiles on separate phones, Wi-Fi/mobile reconnects, simultaneous eating/collisions, respawns, audio, skins, boost and peak-load latency. A same-profile second connection is rejected to prevent duplicate snakes.

## Results and progression safety

Authoritative results are written once per snake generation to `/data/results.sqlite`. Receipts are HMAC-signed and bound to the profile capability. Score coins are `floor(score/3)`, with the separate existing 30 coins per kill preserved. **The public client does not grant coins or XP from an unverified message.** It retains up to 20 pending receipts privately for later redemption.

Cloud wallet redemption is not yet connected: implement a server-only receipt verifier using the same private signing key, a unique result ledger, and transactional profile updates. Link authenticated/guest capabilities securely; never accept client-assigned scores. Decide the exact XP formula before enabling public progression: the provisional receipt formula is not a replacement for existing Practice/Custom progression. Receipts are not logged or rendered. Local legacy progression remains unchanged; its anti-cheat issues remain out of scope for this slice.

## Operational limits and remaining parity

This is a single-process regional arena service, not a global distributed game cluster. No cross-process matchmaking: do not autoscale replicas without sticky room routing and a shared queue. Monitor loop delay, memory, egress, room occupancy and p95 latency; reduce MAX_ROOMS based on measured device/server load, not assumptions. There is no guarantee of 60 FPS on every phone or under WAN delay.

A server restart expires live room capabilities; clients return a clear reconnect failure rather than fabricating a match. Durable results survive only with a persistent volume. Back up SQLite; configure retention and abuse protection before public launch. Spatial indexes bound food/body queries, but full snapshot size still grows with long snakes and recovery keyframes can be large.

Public play uses the shared circle, food artwork, selected two-color skin, avatar, effects, mouse/touch steering, Space/hold boost, radar and top-three HUD. Practice and Custom retain their existing map selection, music/settings and ad flows. Public map-layout variants, full particle-effect parity, ranked wallet redemption, native-device QA, high-load tests, and external production hosting are **not certified or complete**. Custom Match was deliberately not migrated to avoid breaking private rooms. AdMob remains a separate native release requirement.