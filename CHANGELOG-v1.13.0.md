# CHATLOP v1.13.0 RC — rebuild original (unverified build)

Baseline: original v1.11.0. Donor: uploaded chat-main.zip (GitHub snapshot; commit not independently verified). 78 file-level differences identified before merge.

- Preserve original HistorySync, archive/pin/read state handlers, App-State recovery and polling, Inbox media, sender naming, identity normalization and original regression tests. Original group history cap retained (100/chat, 1000/chunk).
- Transplant group broadcast target type, group discovery, membership validation, presets, API routes and frontend group picker. Shared wa.go, database.go and hooks.ts merged by selected hunks. Group cache metadata and on-demand discovery are retained; new undecryptable-message recovery and revised App-State recovery are excluded.
- Transplant Coding Portal provider/model settings, encrypted key configuration, AI readiness/activation and donor AI prompt improvements; Group Guard and status scheduler changes retained.
- Retain donor Docker/Coolify files, official license verification diagnostics, health endpoint, MySQL image and three volume mappings. Rename dockerfile to Dockerfile. No license bypass.
- Add GroupPreset to existing AutoMigrate. No new destructive migration. Existing original startup routines can merge/delete duplicate rows and normalize identities; must test on a restored backup first. No live database/session modified.
- Update package versions and remove stale original release manifest (not a vendor-signed release).

## Validation
- gofmt: 24 changed/new Go files, success.
- Static parity: 11 original wa.go functions identical; seven Inbox files byte-identical (including tests). Compose YAML parses; volume names, MySQL image and Dockerfile path checked; shell syntax passes.
- Go build and backend tests: blocked by Go 1.26.10 download DNS/network failure.
- npm ci (offline): root and frontend dependencies absent from cache; frontend build fails missing vite/client and node types.
- npm run test:release: 7 pass, 3 fail due to missing yauzl/yazl. Logs in docs/rebuild-validation.
- Docker engine unavailable; no actual compose build, DB migration, license, WhatsApp or AI integration test. Do not deploy directly to production without staging validation.

## Preserved functions
processHistorySync, finishHistorySync, RequestHistorySync, RequestDeepHistorySync, SyncConversationUnread, RequestTimelineRepair, syncReadStates, reconcileReadStates, GroupParticipantName, FormatGroupInboxText, storeResentMessage (exact source parity checked). wa_pins.go, history_sync.go, inbox_media.go, chat.go, inbox_chat_metadata.go, inbox_chat_parity_test.go and wa_pins_test.go byte-identical.

## Local PowerShell validation
From extracted source root, with Go 1.26.10 and Node >=22.12 (Node 24 recommended):
```powershell
npm ci
npm --prefix frontend ci
go mod download
go build ./backend
go test ./backend/...
go vet ./backend/...
npm --prefix frontend run build
npm run test:release
docker compose config --quiet
docker compose build
```
Stop on any nonzero exit. Compose requires existing runtime variables, never commit secrets. For Windows local run use original npm start after configuring local test MySQL and official license. Never connect a second instance to the same live session.

## Git workflow
Create a rebuild branch from main, copy extracted source into a clean working tree (including removal of obsolete recovery files and lowercase dockerfile; preserve .git and local secrets). Review git status and diff, then git add -A, git commit -m "Rebuild CHATLOP v1.13.0 from original Inbox", git push -u origin rebuild-v130. Merge to main only after validation. On case-insensitive Windows use git mv dockerfile Dockerfile.tmp then git mv Dockerfile.tmp Dockerfile if necessary.

## Deployment checklist
- Backup MySQL, app-data and license-state consistently before startup; verify restore. Use isolated staging copies and do not run same WhatsApp session concurrently. Keep existing Coolify resource/volume identities and encryption/JWT/license environment.
- Check healthz, DB startup logs, license verification and existing session without QR reset.
- Compare archive/private/group, pins, unread, history, sender names, media and offline persistence against same-account WhatsApp reference; counts vary over time. Test changes from phone and Inbox in both directions.
- Test group picker, preset create/edit/duplicate, authorized group text/image broadcast and result counters; use consenting test groups. Test invalid group rejection and Group Guard on a test group.
- Test Coding Portal model list, encrypted key persistence, simulation and activation; verify no credentials in logs.
- Restart app and verify data/session/license persist; monitor query latency and App-State errors. Roll back image/commit and restore consistent backup if migration changes prevent safe rollback. Never use docker compose down -v.
