# v1.12.1 RC — archive integrity
Based on v120-RC ZIP, not verified against deployed Git SHA.
Group discovery metadata must not clear archive flags. Partial history without an explicit archive field must not be interpreted as unarchive. Explicit false remains supported for history seeds. Removed duplicate history archive write. Added regression test.
Build/test pending: Go 1.26.10 unavailable in offline environment. App-state timeout, missing sender keys, media and status remain unresolved. No changes to license, database schema or session volumes.
