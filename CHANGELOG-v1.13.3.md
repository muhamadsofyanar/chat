# v1.13.3 performance RC
- Inbox group endpoint returns local discovery without blocking on WhatsApp metadata, including legacy refresh=1 callers.
- Existing per-agent throttled background refresh retained; composer polls every 10 seconds while enabled.
- Existing loaded groups remain usable on refetch error.
- Existing send-time permission validation and uncertain status protection unchanged.
- Not implemented: persistent permission metadata, sync progress/timestamp, participant panel, bulk moderation, domain whitelist, status reconciliation.
- Full build and live tests not verified.
