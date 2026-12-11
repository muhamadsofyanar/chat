# Preview 4
Based on Preview 3. POST /api/v1/broadcasts now accepts target_type=group with either recipients (number is group JID) or preset_name. Group membership is checked, duplicates removed, rotation rejected. Existing number mode remains default. Use only groups that have agreed to receive messages. AI model catalog redirects disabled to avoid forwarding credentials.

Example JSON: {"target_type":"group","preset_name":"My Groups","message":"Informasi kegiatan"}

Not verified: Go build (toolchain download unavailable), frontend build, live WhatsApp, database migration. Custom AI Base URL and status delivery fix remain pending. No Docker/license changes.
