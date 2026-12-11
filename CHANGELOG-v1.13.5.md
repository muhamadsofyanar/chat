# 1.13.5 RC
- Restore Typography sx hotfix from production instructions.
- Group member dialog, admins first, admin-only filter, avoid duplicate number display, ASCII separator, distinguish known non-admin from unknown. Match self LID in participant JID.
- Anti-spam admin filter and confirmed bulk activation for visible admin groups, preserving other rules; reports partial failures.
- Optional domain allowlist (additive GORM column allow_domains); flood fallback to sender JID.
- Domain regression test added, not executed. Go toolchain unavailable; npm offline cache incomplete. Build and live tests required before deployment. Production commit not independently fetched.
- Deferred: mass moderation actions, verified deletion/kick receipts, status reconciliation, persistent group metadata and sync indicators.
