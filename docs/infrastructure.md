# Infrastructure guide

## What is active after merging (no setup needed)
- Timeouts on database calls (reads 8 s, writes 20 s). Only reads are retried.
- Circuit breaker: 5 failures in a row pause database calls for 15 s.
- Leaderboard cached for 15 s in server memory (per server copy).
- Security headers, loading placeholders, layout fixes.
- `/health` on the game server reports an instance id (server must be redeployed).

## Needs outside setup (NOT operational until you do it)

### Daily backups
1. Get a PostgreSQL connection string for the database. If Lovable Cloud does not give you one, this cannot be used; ask Lovable what backup or export it offers.
2. GitHub > Settings > Secrets and variables > Actions: add `DATABASE_URL` and `BACKUP_PASSPHRASE` (long and random; keep a copy elsewhere, without it backups cannot be opened).
3. Actions > Database backup > Run workflow. Check that it succeeds and download the file.
4. The repository is public, so others can download the encrypted file. A weak passphrase exposes player data. Making the repository private is safer.
5. Files are kept 30 days. Download one regularly. GitHub may pause schedules in inactive repositories.

### Recovery drill (use an EMPTY database)
    export BACKUP_PASSPHRASE=...  RESTORE_URL=postgres://.../empty_db
    bash scripts/restore.sh db.dump.gpg
The script refuses a database that already has tables. Only the `public` schema is backed up.

### Database permission hardening (optional)
Take a backup, then run `scripts/sql/harden_permissions.sql` in the SQL editor. It removes browser write access the app does not use, including the old online mode's functions. The undo statements are at the end of the file.

### Redis (optional)
Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as server secrets to share the leaderboard cache between server copies. Upstash is an outside service; check its free limits first. Not tested against a real Redis. Sessions are not stored in Redis.

### Load balancing
The game server keeps rooms in memory. Several copies would need sticky routing so a player reconnects to the same copy, and players on different copies never share a room. Run ONE copy until shared matchmaking exists. Each copy already has `/health` (503 while shutting down).

## Secrets
`.env` holds only public Supabase values. Never commit the service role key, database URL, passphrase or `RESULT_SIGNING_KEY`.

## Rollback
- Code: revert the commit on GitHub, then publish again.
- Permission SQL: run the undo statements. To restore table writes: `GRANT INSERT, UPDATE, DELETE ON <table> TO anon, authenticated;`
- Redis: delete the two variables.
- Backups: disable the workflow in the Actions tab.
- No database schema or player data is changed by merging this.

## Known open security risk
Scores, coins and XP are reported by the browser, so a determined player can fake them (including through the coin sync). Fixing this needs the server to calculate rewards and purchases.
