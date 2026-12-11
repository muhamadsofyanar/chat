# CHATLOP v1.11.8 RC
Based on P6; adds status upload timing and a connection check immediately before sending. No automatic retry of uncertain sends. Added regression test for disconnect after upload.

Before deployment: back up database and persistent volumes; retain previous commit. Run `npm ci` and `npm run build` in frontend; run `go test ./backend/services ./backend/handlers ./backend/database` from root with required Go toolchain. Do not deploy if build/tests fail.

After deployment: check health, WhatsApp session, incoming group messages, archive/pin/read sync, group picker/presets, consented text/image blast, AI simulation and handoff, group guard configuration, and one test status. Verify status on phone before any retry. Inspect `[status-story]` upload/send_ack logs. No claim of recovery of missing sender keys or old messages until verified.

Validation here: Go toolchain download blocked by DNS/network; full build and runtime tests not executed. Release candidate only.
