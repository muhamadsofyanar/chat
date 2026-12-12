# v1.13.7 RC
- Optional grouping of pending moderation display by group and known sender; individual messages remain accessible. Grouping is visual, not a new bulk action.
- Anti-spam settings shortcut in group details for confirmed admins.
- Kick now checks group membership after the remove request, with a bounded context; unknown results return an error rather than success. Identity alias and server freshness limitations remain.
- No schema change. Full builds and live WhatsApp tests pending.
