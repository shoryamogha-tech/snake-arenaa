# Roadmap

## Current request — clear controls and food feedback
- [x] Make settings and coin balance legible on phone and desktop
- [x] Improve cached food artwork and add mouth-attraction animation without changing gameplay values
- [x] All 50 tests pass; four screen sizes show readable controls, settings/shop actions work, and offline food rendering plus resume run without page errors

## Current request — restore scattered smaller food
- [x] Restore independent random food positions and halve artwork, pickup size, and food score/growth values across all arenas
- [x] Preserve food counts, eating sounds and ten-second magnets; support fractional growth safely
- [x] All 49 regression tests pass; desktop/phone and private-room checks confirm half-sized scattered food with no page errors
- [x] Correct review findings: preserve fractional private-match scores and rewarded-revival growth, and retain original eating sounds for dropped mass

## Current request — food and magnets
- [x] Enlarge and cluster food with triple score/growth in all active modes
- [x] Guarantee magnet pickups and ten-second nearby collection with countdowns
- [x] Pass all 45 tests, verify larger cached food artwork in desktop/phone gameplay, retain eating audio with bounded voices, and complete a clean code review

## Current request — arena, bots, rewards, and play buttons
- [x] Match Online, Offline, and Custom Match button sizes and show all labels without clipping
- [x] Increase arena width and height by 30% in local, private, and public modes; preserve the current camera view
- [x] Add 90- and 150-segment bot bodies and a very-easy subset while preserving other bot behavior and respawn traits
- [x] Multiply score-based match payouts by five without changing kill rewards or cosmetic prices; settle private rewards once on death, end, leave, or closure
- [x] Pass all 40 tests, verify buttons at five screen sizes, measure 60 FPS in active phone/desktop matches, and verify two-player private-room start and closure
- [ ] Hosted public matches and signed-result wallet redemption remain externally blocked; local Online fallback and private rooms are verified

## Current request — smooth, stable gameplay pass
- [x] Audited Practice/AI, public fallback, and Custom Match loops; fixed verified refresh-rate movement and input-release problems
- [x] Added bounded fixed-step simulation, capped canvas render resolution, and indexed nearby food/body searches without changing match rules
- [x] Preserved mouse/touch/keyboard boost behavior; improved the public-match joystick and reset held controls after interruptions
- [x] Ran 25 focused tests and Playwright checks at 550×577 and 1280×900; local AI stayed playable with no browser errors
- [ ] Verify a hosted public WebSocket match across devices; no live server address is configured

## Current request — seamless public-or-AI Play Online
- [x] Launch local AI play immediately if no public server URL is configured
- [x] Automatically fall back to AI if a configured live-server connection fails
- [x] Keep real players and bots together in the authoritative arena when online connects
- [x] Verify the no-server flow starts AI directly, has no unavailable screen, and labels local bots honestly

## Current request — larger, smarter bots in the shared online arena
- [x] Raise public arena fill target from 10 to 13, improving bot counts by about 30%
- [x] Give half the bots modestly improved strategy and add big/bigger bot body sizes
- [x] Connect Play Online to the authoritative shared live arena and preserve Practice/Custom Match
- [x] Test bot rules and verify Play Online plus the Practice fallback in the phone-sized preview
- [ ] Host the public server and set its connection address; required for genuine cross-device matches

## Multiplayer foundation — implementation and deployment
- [x] Implement public queue, human-first bot fill, authoritative simulation and reconnect lifecycle
- [x] Add fair Easy/Normal/Hard bot strategies, smooth synchronization and honest player indicators
- [x] Preserve controls, cosmetics, scoring, XP, food and private rooms
- [ ] Connect a hosted public WebSocket server and verify two-client play; requires an external server URL

## Current request — remove Play Online
- [x] Remove the public online menu action and its mounted game screen; preserve Practice and Custom Match

## Current request — online visual parity
- [x] Match Online to the green Practice/Custom arena and compact game HUD
- [x] Show three ranked participants only; hide aggregate bot and online-player counters
- [x] Preserve shared real-player matchmaking and bot filling; clarify home Online and Practice buttons
- [x] Verified mobile home and arena display at 393×537, exactly three ranked rows and hidden aggregate counts; two-device public connection still requires external server hosting

## Public online matches — reactivated
Public Play Online is connected to the authoritative shared arena when its server address is configured. If unavailable, it now starts AI play automatically; private Custom Match remains separate.

## Current request — shop, cosmetics, and Android ads
- [x] Latest correction: raise only the last five paid products in each cosmetic category by 50%; keep all earlier prices, ownership, and earned rewards unchanged
- [x] Add shared smooth skin textures to both modes and polished animated shop previews
- [x] Harden rewarded-ad callbacks and separate explicit development tests from production availability
- [x] Prepare Google AdMob / Google Play integration handoff and document external release blockers in docs/android-admob-release.md
- [x] Run focused economy/ad tests (11 passing) and verify shop and classic gameplay rendering; no browser runtime errors
- [ ] Live Android ads and Google Play release: blocked on native Android shell, AdMob IDs, consent configuration, signing, and physical-device testing
- [ ] Full production certification: blocked on authoritative multiplayer and secure progression work from the broader upgrade below; two-client room/ad lifecycle remains unverified

## Preserved and verified foundations
- [x] Portrait-first installable mobile app, animated home screen, sound and pop feedback
- [x] Canvas gameplay with desktop mouse and mobile touch steering
- [x] Circular arena, tactical radar, local AI, skins, avatars, effects, settings, and shop
- [x] Backend-backed private rooms with six-character codes and live player broadcasts
- [x] Persistent ranked profile/leaderboard storage and rewarded-respawn web/native bridge

## Professional upgrade — uploaded brief
- [ ] Phase 1 — Shared engine foundation: shared food rules/art complete; remaining work is fixed-timestep physics, frame-independent movement, spatial grid, pooled particles, graphics quality, FPS profiling
- [ ] Phase 2 — Controls and game feel: responsive joystick, dedicated boost with recoverable energy, sensitivity and handedness, desktop Space/ESC, haptics, camera zoom, collision and spawn audit
- [ ] Phase 3 — Food system: centralized 70/25/5 ice-cream/burger/pizza configuration, original artwork, collection feedback, particles, score popups, sounds, energy, and smooth growth
- [ ] Phase 4 — Honest game modes: Play vs AI with Easy/Normal/Hard; remove simulated online claims until real matchmaking is available
- [ ] Phase 5 — Custom rooms: 2–10 players, ready state, host transfer, validation, reconnect states, interpolation, synchronized food/death/results, and multi-client tests
- [ ] Phase 6 — Authoritative multiplayer: persistent game-server integration for matchmaking, movement validation, collisions, scores, food, disconnects, and reconnects
- [ ] Phase 7 — Secure progression: nickname-first guest profile, levels/XP, complete stats, achievements, match results, transaction ledger, server-validated coins and ownership
- [ ] Phase 8 — Missions and rewards: three daily missions, seven-day reward cycle, duplicate-claim protection, and server-side time validation
- [ ] Phase 9 — Leaderboards and friends: global/weekly/friends/country views across score/length/kills/survival, friend requests, presence, invites, and share cards
- [ ] Phase 10 — Cosmetics and settings: requested original skin set, trails/kill effects/food themes, purchase/equip/owned states, full audio/graphics/control/language/privacy/account preferences
- [ ] Phase 11 — Screen polish: match-state flow, HUD, game-over metrics, fast restart, optional first-run tutorial, safe-area and phone/tablet/desktop layout audit
- [ ] Phase 12 — Final QA: full matches, two-client rooms, reconnection, economy, cloud saving, responsive views, low-end profiling, memory/network checks, console/build/security pass

## Immediate correctness and security findings
- [x] Local modes are now labeled Play vs AI and Practice rather than genuine public multiplayer
- [ ] Ranked score, kills, XP, and coin rewards currently trust client-submitted values
- [ ] Custom-room player updates and event inserts are open to anonymous callers and lack player ownership checks
- [ ] Classic collision, food lookup, and AI sensing use broad array scans; snake segment updates use costly array unshift operations
- [ ] Classic and custom-room engines duplicate movement/rendering rules and have already drifted
- [x] Food, economy, and rewarded-ad bridge tests added; multiplayer integration coverage still required

## External requirements
- [ ] A persistent authoritative game server is required for genuine public matchmaking and competitive anti-cheat; database subscriptions alone are not enough
- [ ] Real AdMob requires the Android app shell and production ad unit IDs; the web/native bridge is prepared
- [ ] In-app purchases require store products, verification credentials, and native billing integration