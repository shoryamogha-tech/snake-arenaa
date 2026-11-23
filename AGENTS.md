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
- Bake cosmetic segment textures into a bounded canvas cache shared by arenas and previews; avoid per-segment gradient generation during frames.
- Require exact rewarded-ad request IDs, one active presentation, and native earned-reward confirmation; development simulation must be explicit and unavailable in production builds.
- Keep Android release integration instructions under `docs`; the web bridge is not an installed native AdMob SDK or a Google Play release artifact.
- Public online play uses the separate persistent Bun/WebSocket service in `multiplayer/server.ts`; one authoritative `LiveWorld` contains both real players and labeled bots, while clients submit steering only. Keep the web app honest and show an unavailable state rather than simulating online play when its public server URL is not configured; private Custom Match remains separate.
