# v1.13.8 RC — Stability increment
- Separate confirmed group metadata from names learned through Inbox history in CachedGroups. Inbox-only discovery remains available through InboxGroupChoices.
- Group member display can use locally available business/profile names after saved names, including phone alias lookup. No network scraping.
- Moderation activity query reports database errors and uses stable ordering.
- Dismiss only pending entries; bulk dismiss visible pending entries with confirmation and partial result reporting. No bulk kick or send.
- No schema change. Full builds and live tests pending. Persistent metadata, sync progress, status verification and label filtering remain deferred.
