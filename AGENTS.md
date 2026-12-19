<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep shared arena rules in `src/lib/game`; both classic and Custom Match modes consume them to prevent gameplay drift.
- Use shared fixed-step timing for local and Custom Match loops and reusable spatial-grid helpers for nearby queries; consistent physics and indexed proximity searches reduce frame-dependent movement and lag.
- Bake cosmetic segment textures and food artwork into bounded canvas caches shared by arenas and previews; avoid repeated gradients, paths, and glow rendering during frames.
- Require exact rewarded-ad request IDs, one active presentation, and native earned-reward confirmation; development simulation must be explicit and unavailable in production builds.
- Keep Android release integration instructions under `docs`; the web bridge is not an installed native AdMob SDK or a Google Play release artifact.
- Public online play uses the separate persistent Bun/WebSocket service in `multiplayer/server.ts`; one authoritative `LiveWorld` contains real players and labeled bots, while clients submit steering only. If the server address is missing or unreachable, start local AI play without an unavailable screen; never represent bots as humans. Keep private Custom Match separate.
