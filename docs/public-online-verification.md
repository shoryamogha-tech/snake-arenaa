# Public online implementation and verification

## Play Online behavior
- With a configured, reachable game server, Play Online connects to the authoritative public arena. Real players and clearly labeled bots share the same live simulation.
- The server starts a match after two real players arrive or the short matchmaking wait expires, fills the arena with bots, and lets later real players join existing arenas.
- If no live server address is configured, Play Online starts the local AI/bot game immediately. If a configured server cannot connect or reconnect, the app automatically falls back to local AI without showing an unavailable screen.
- The local fallback labels itself AI Practice and calls opponent snakes Arena Bots; it does not display fake online join notices.
- Local AI matches remain separate from public matches; real players can join only while the hosted public server is reachable.

## Current verification
- Bot tests verify a 13-participant target, six modestly smarter bots per group of twelve, regular/big/bigger bot bodies, and bots yielding places to new real players.
- Connection tests verify immediate local fallback without a server address, continued matchmaking with a configured server, and fallback on terminal connection failure.
- In the phone-sized preview with no server address configured, Play Online opened the local AI arena directly; its AI Practice label and bot names were visible, with no unavailable screen or browser runtime error.

## External requirement
- Genuine cross-device play is not available until the separate persistent server is hosted and its public `VITE_MULTIPLAYER_URL` is configured. See [live multiplayer server setup](live-multiplayer-server.md).