# Public online implementation and verification

## Changed
- Home now opens genuine shared multiplayer through **PLAY ONLINE**; **PRACTICE · AI** retains the existing local game.
- Global matchmaking fills existing active arenas before creating another, with a maximum of 12 human sessions per arena.
- Labeled bots fill to ten participants and yield their spaces to humans. Human occupancy depends on actual concurrent players; a human majority cannot be guaranteed.
- The backend owns movement, food, collisions, scores, kill credit, spawning, and the top-ten match leaderboard. Clients send steering and boost intent only.
- Touch joystick, desktop mouse steering, boost, death, respawn, leaving, and connection recovery are included.
- Reconnection reuses the same session instead of spawning a duplicate player.

## Preserved
Practice gameplay, custom-room implementation, shop pricing, existing skins/themes/effects, and the native rewarded-ad integration were not replaced.

## Performance and reliability
Canvas rendering is independent of React updates, with offscreen culling, bounded pixel density, cached snake textures, and interpolation between backend snapshots.
Requests are sequential to avoid overlapping polls. Backend arena updates are locked, and matchmaking serializes arena assignment.

## Verified
- All 13 automated tests pass, including top-ten ordering and bot filling.
- Automatic build reports success.
- Two independent browser contexts joined the same arena and received the same participants and top-ten ranking.
- Leaving one client kept the other in the arena and restored a filler bot.
- Mobile boost pressed/released correctly; touch joystick rendered in mobile emulation.
- Offline recovery reused the arena/session without duplicating the player.
- Death overlay, play-again respawn, and returning to the menu worked.
- No browser runtime errors were observed during these checks.

## Remaining risks and external requirements
- This is a bounded, request-driven database simulation, not a continuously running high-scale websocket game server. Observed round trips ranged roughly from 0.5 to 2 seconds; interpolation reduces visual stepping but cannot remove steering latency. Load testing and a dedicated tick server remain necessary for competitive-scale production.
- No regional latency or worldwide physical-device tests were performed.
- Existing persistent profile scores/economy and private-room ownership security remain separate unresolved upgrade items; this work verifies the live online-match top ten, not secure all-time rankings.
- Cosmetics beyond selected snake colors and texture rendering, and rewarded respawn, have not been extended into public online matches.
- Android ads still require a native shell, production ad IDs, consent setup, signing, and physical-device verification.
- Private-room regression, long-duration play, and multiplayer load tests were not completed in this change.