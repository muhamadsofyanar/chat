# P6 — on-demand group discovery refresh

Inbox group list triggers a background refresh, deduplicated per agent with a one-minute cooldown. The request still returns the local snapshot; reopen the selector to see refreshed results. Membership validation remains unchanged. No schema, license or Docker changes. AI and Status behavior unchanged. Full build and live tests pending (Go toolchain download unavailable).
