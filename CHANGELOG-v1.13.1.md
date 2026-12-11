# v1.13.1 RC — Group validation
Baseline: v1.13.0 RC archive; production Git commit not independently retrieved. Dockerfile uppercase and obsolete group recovery files absent in baseline.
- Web and API queue syntactically valid group JIDs without a batch membership lookup. Worker checks live membership and admin-only posting permission individually before sending. Unverified or unauthorized groups are skipped with existing recipient error reporting. Disconnect interrupts the job; cancellation is rechecked after verification. All-skipped jobs report failed rather than done.
- Existing send error handling, WhatsApp restrictions, delay settings, Inbox, database schema, license and Docker volumes retained. Only send to groups where posting is authorized and welcome.
- Invalid JID syntax still rejects the request. No automatic retry added. The old batch helper remains unused.
- gofmt completed. Backend build attempted with local Go 1.23.2 and blocked by minimum Go 1.26.0; compilation and runtime not verified. No frontend source changes; frontend build and regression tests not run.
- Validate locally with Linux AMD64 go build, then native go test; test one authorized group and one admin-only group where account is not admin, verify report and no unauthorized send. Test disconnect and cancellation before production deployment.
