// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// WA AI Assistant — WhatsApp AI & Blast.
// © 2026 ngertikode.id. Hak cipta dilindungi.
// Penggunaan tunduk pada EULA (docs/EULA.md). Dilarang menjual ulang atau
// mendistribusikan source code ini. Menghapus pemberitahuan ini melanggar lisensi.

package main

import (
	"context"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	"wa-assistant/backend/config"
	"wa-assistant/backend/customermedia"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/handlers"
	"wa-assistant/backend/license"
	"wa-assistant/backend/services"
	"wa-assistant/backend/ui"

	"github.com/gin-gonic/gin"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "license-reset" {
		if err := license.Reset(); err != nil {
			log.Fatalf("Reset lisensi gagal: %v", err)
		}
		log.Println("Lisensi berhasil di-reset. Jalankan aplikasi kembali untuk aktivasi di mesin ini.")
		return
	}

	database.Init()
	// Knowledge versions are reviewed explicitly; never delete duplicates on startup.

	// Verifikasi lisensi saat startup.
	if !license.Verify() {
		ui.LicenseError(license.VerifyMessage)
	}
	if wm := license.GetWatermark(); wm.IsBound {
		log.Printf("[license] Source code berlisensi untuk: %s <%s> (Order: %s)", wm.Owner, wm.Email, wm.OrderID)
	}
	appCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// The packaged member launcher owns stdin. Closing its pipe asks the backend
	// to finish scheduled work and shut down cleanly when the launcher exits.
	if config.EnvBool("CHATLOOP_MEMBER_MODE", false) {
		go func() {
			_, _ = io.Copy(io.Discard, os.Stdin)
			stop()
		}()
	}
	// A terminal license decision or expired offline grace triggers the same
	// graceful shutdown path as SIGTERM.
	license.StartHeartbeat(appCtx, func(message string) {
		log.Printf("Shutdown karena lisensi: %s", message)
		stop()
	})

	// Optional tracing must not prevent the WhatsApp service from starting.
	telemetryShutdown, telemetryErr := services.InitAITelemetry(appCtx)
	if telemetryErr != nil {
		log.Printf("Telemetry AI: %v", telemetryErr)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = telemetryShutdown(ctx)
	}()
	services.InitAI()
	services.InitEmbedding()
	services.StartEmbeddingRuntime(appCtx)
	customermedia.Start(appCtx)
	if err := gateway.Recover(database.DB); err != nil {
		log.Fatalf("Gagal memulihkan status pengiriman: %v", err)
	}
	if err := handlers.RecoverFollowUpTasks(database.DB); err != nil {
		log.Fatalf("Gagal memulihkan status tindak lanjut: %v", err)
	}
	if err := gateway.CleanupJobs(database.DB); err != nil {
		log.Fatalf("Gagal memulihkan antrean pesan: %v", err)
	}
	if err := services.StartDeviceHealth(handlers.OnDeviceHealthEvent); err != nil {
		log.Fatalf("Gagal memuat status nomor: %v", err)
	}
	services.InitWA(config.Env("DB_PATH", "./wa-assistant.db"))
	services.SetHandlers(handlers.OnWAMessage, handlers.OnDeviceLinked)
	services.SetOutgoingMessageHandler(handlers.OnWAOwnMessage)
	services.SetHistorySyncHandler(handlers.OnWAHistorySync)
	services.SetMessagePinHandler(handlers.OnWAMessagePin)
	services.SetMessageReactionHandler(handlers.OnWAMessageReaction)
	services.SetChatPinHandler(handlers.OnWAChatPin)
	services.SetMessageStarHandler(handlers.OnWAMessageStar)
	services.SetMessageEditHandler(handlers.OnWAMessageEdit)
	services.SetPollVoteHandler(handlers.OnWAPollVote)
	services.SetChatArchiveHandler(handlers.OnWAChatArchive)
	services.SetChatDeleteHandler(handlers.OnWAChatDeleted)
	services.SetDeleteForMeHandler(handlers.OnDeleteForMe)
	services.SetInboxCallHandler(handlers.OnInboxCall)
	services.SetHistoryChatStateHandler(handlers.OnWAHistoryChatState)
	services.SetWhatsAppReadStateHandler(handlers.OnWAWhatsAppReadState)
	services.SetInboxPrivacyHandlers(handlers.OnWAInboxBlocklist, handlers.OnWAInboxAudioPlayed)
	services.SetLabelHandlers(handlers.OnLabelEdit, handlers.OnLabelAssoc)
	services.SetConnectedHandler(handlers.OnAgentConnected)
	services.SetReceiptHandler(handlers.OnWAReceipt)
	services.SetChatPresenceHandler(handlers.OnWAChatPresence)
	services.SetGroupUpdateHandler(handlers.OnWAGroupUpdate)
	services.SetInboxPresenceHandler(handlers.OnWAInboxPresence)
	services.SetChannelUpdateHandler(handlers.OnChannelUpdate)
	services.SetMessageRevokeHandler(handlers.OnWAMessageRevoked)
	handlers.InitGroupGuard()

	// Sambungkan ulang semua agent yang sudah ter-link.
	services.Go("StartAgents", handlers.StartAgents)
	services.StartReconnectWatchdogCtx(appCtx, 30*time.Second)

	// Lanjutkan broadcast yang sempat terhenti saat server mati; tandai jadwal yang nyangkut.
	handlers.CleanupStuckSchedules()
	services.Go("ResumeBroadcasts", handlers.ResumeBroadcasts)
	// Buang sisa thread sistem WhatsApp (status@broadcast, @newsletter) yang lolos
	// sebelum filter jalur live aktif.
	if !config.EnvBool("GOODWORKS_UPGRADE", false) {
		handlers.CleanupBroadcastJunk()
	}
	// Buang relasi CS→nomor yang yatim (nomor sudah dihapus) agar form CS bisa
	// disimpan dan tidak memunculkan "Nomor X" tanpa checkbox.
	handlers.CleanupOrphanAssignments()

	// Seed daftar kota RajaOngkir ke DB lokal (async, non-blocking).
	services.Go("SeedShippingCities", services.SeedShippingCities)

	// Scheduler pesan terjadwal + pembersihan media lama.
	handlers.StartSchedulerCtx(appCtx)
	handlers.StartMediaCleanup(config.EnvInt("MEDIA_RETENTION_DAYS", 30))
	// Retry pesan WhatsApp yang gagal terkirim.
	handlers.StartFailedSendRetry(appCtx)
	handlers.StartQueuedMessages(appCtx)
	handlers.StartWebhookDeliveries(appCtx)
	handlers.StartHandoffNotifications(appCtx)
	handlers.StartFollowUpReminderNotifications(appCtx)
	// Meta CAPI tidak digunakan — instalasi internal.

	// Bersihkan entry throttle login yang kadaluarsa secara berkala.
	handlers.StartLoginThrottleSweeper()

	r := newRouter()
	port := config.Env("PORT", "3030")
	host := config.Env("HOST", "")
	srv := &http.Server{Addr: host + ":" + port, Handler: r}
	go func() {
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()
	ui.StartupOK(port)

	<-appCtx.Done()
	log.Println("Mematikan server (graceful)…")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown gagal: %v", err)
	}
	log.Println("Server berhenti.")
}

// Keep route registration separate from workers and external connections so
// that tests can exercise the complete HTTP stack without linking a device.
func newRouter() *gin.Engine {
	r := gin.Default()
	if config.Env("APP_ENV", "development") == "production" {
		// Do not trust arbitrary forwarded client IP headers.
		if err := r.SetTrustedProxies(nil); err != nil {
			log.Fatal(err)
		}
	}
	r.GET("/healthz", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
		defer cancel()
		db, err := database.DB.DB()
		if err != nil || db.PingContext(ctx) != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "unavailable"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})
	maxRequestMB := config.EnvInt("MAX_REQUEST_MB", 64)

	registerFrontendRoutes(r, config.Env("STATIC_DIR", "frontend/dist"))

	r.MaxMultipartMemory = int64(config.EnvInt("MAX_MULTIPART_MEMORY_MB", 16)) << 20
	r.Use(handlers.BodySizeLimit(int64(maxRequestMB)<<20), handlers.CORS())

	api := r.Group("/api")
	{
		api.POST("/login", handlers.Login)
		api.GET("/verify-email", handlers.VerifyEmail)
		api.POST("/resend-verification", handlers.ResendVerification)
		api.POST("/forgot-password", handlers.ForgotPassword)
		api.POST("/reset-password", handlers.ResetPassword)
		api.GET("/agents/:id/media/:cid", handlers.ServeMedia)
		api.GET("/agents/:id/profile-picture", handlers.ServeProfilePicture)
		api.GET("/agents/:id/products/:pid/image", handlers.ServeProductImage)
		api.GET("/agents/:id/knowledge/:kid/image", handlers.ServeKnowledgeImage)
		api.GET("/agents/:id/flow/image", handlers.ServeFlowImage)
		api.GET("/me", handlers.AuthMiddleware(), handlers.Me)
		api.PUT("/profile", handlers.AuthMiddleware(), handlers.UpdateProfile)
		api.PUT("/change-password", handlers.AuthMiddleware(), handlers.ChangePassword)

		// REST API publik (autentikasi API key per-nomor) untuk integrasi eksternal.
		v1 := api.Group("/v1", handlers.APIKeyMiddleware())
		{
			v1.POST("/messages", handlers.APISendMessage)
			v1.GET("/messages/:message_id/status", handlers.APIMessageStatus)
			v1.POST("/messages/:message_id/cancel", handlers.APICancelQueuedMessage)
			v1.GET("/messages/:message_id/media", handlers.APIServeMessageMedia)
			v1.GET("/messages/:message_id/analysis", handlers.APIMessageAnalysis)
			v1.POST("/messages/:message_id/reaction", handlers.APIReactMessage)
			v1.POST("/messages/:message_id/edit", handlers.APIEditMessage)
			v1.POST("/messages/:message_id/revoke", handlers.APIRevokeMessage)
			v1.POST("/messages/:message_id/pin", handlers.APIPinMessage)
			v1.POST("/messages/:message_id/star", handlers.APIStarMessage)
			v1.POST("/messages/:message_id/forward", handlers.APIForwardMessage)
			v1.POST("/otp/request", handlers.APIRequestOTP)
			v1.POST("/otp/verify", handlers.APIVerifyOTP)
			v1.POST("/check", handlers.APICheckNumber)
			v1.GET("/status", handlers.APIStatus)
			v1.GET("/openapi.json", handlers.APIOpenAPISpec)
			v1.GET("/contacts", handlers.APIListContacts)
			v1.POST("/contacts", handlers.APISaveContact)
			v1.GET("/contacts/:number", handlers.APIGetContact)
			v1.PUT("/contacts/:number", handlers.APIUpdateContact)
			v1.DELETE("/contacts/:number", handlers.APIDeleteContact)
			v1.GET("/group-presets", handlers.APIGroupPresets)
			v1.PUT("/group-presets", handlers.APIGroupPresets)
			v1.DELETE("/group-presets", handlers.APIGroupPresets)
			v1.GET("/groups", handlers.APIListGroups)
			v1.POST("/groups", handlers.APICreateGroup)
			v1.GET("/groups/:jid", handlers.APIGetGroup)
			v1.PUT("/groups/:jid", handlers.APIUpdateGroup)
			v1.POST("/groups/:jid/messages", handlers.APIGroupSendMessage)
			v1.GET("/groups/:jid/invite-link", handlers.APIGroupInviteLink)
			v1.POST("/groups/:jid/invite-link/reset", handlers.APIResetGroupInviteLink)
			v1.POST("/groups/:jid/leave", handlers.APILeaveGroup)
			v1.POST("/groups/:jid/participants", handlers.APIGroupParticipants)
			v1.POST("/group-invites/join", handlers.APIJoinGroup)
			v1.GET("/chats", handlers.APIListChats)
			v1.GET("/chats/:number/messages", handlers.APIChatMessages)
			v1.POST("/chats/:number/read", handlers.APISetChatRead)
			v1.POST("/chats/:number/typing", handlers.APIChatTyping)
			v1.POST("/chats/:number/pin", handlers.APISetChatPinned)
			v1.POST("/chats/:number/archive", handlers.APISetChatArchived)
			v1.POST("/chats/:number/disappearing", handlers.APISetChatDisappearing)
			v1.GET("/chats/:number/labels", handlers.APIChatLabels)
			v1.POST("/chats/:number/labels", handlers.APISetChatLabel)
			v1.GET("/labels", handlers.APIListLabels)
			v1.POST("/labels", handlers.APICreateLabel)
			v1.POST("/labels/sync", handlers.APISyncLabels)
			v1.GET("/blocklist", handlers.APIListBlocklist)
			v1.POST("/blocklist", handlers.APISetBlocklist)
			v1.GET("/calls", handlers.APIListCalls)
			v1.POST("/calls/:call_id/reject", handlers.APIRejectCall)
			v1.GET("/media/:cid", handlers.APIServeMedia)
			v1.POST("/broadcasts", handlers.APICreateBroadcast)
			v1.GET("/broadcasts", handlers.APIListBroadcasts)
			v1.GET("/broadcasts/:id", handlers.APIBroadcastStatus)
			v1.GET("/broadcasts/:id/recipients", handlers.APIBroadcastRecipients)
			v1.POST("/broadcasts/:id/cancel", handlers.APICancelBroadcast)
		}
		api.GET("/settings/api-config", handlers.AuthMiddleware(), handlers.RequireTenantAdmin(), handlers.GetAPIConfig)
		api.GET("/settings/embedding-status", handlers.AuthMiddleware(), handlers.RequireTenantAdmin(), handlers.GetEmbeddingStatus)
		api.GET("/settings/media-status", handlers.AuthMiddleware(), handlers.RequireTenantAdmin(), handlers.GetMediaStatus)
		api.PUT("/settings/api-config", handlers.AuthMiddleware(), handlers.RequireSuperAdmin(), handlers.SaveAPIConfig)
		api.GET("/settings/embedding-models", handlers.AuthMiddleware(), handlers.RequireSuperAdmin(), handlers.ListEmbeddingModels)
		api.GET("/settings/chat-models", handlers.AuthMiddleware(), handlers.RequireSuperAdmin(), handlers.ListChatModels)
		api.POST("/settings/chat-models", handlers.AuthMiddleware(), handlers.RequireSuperAdmin(), handlers.ListChatModels)
		api.GET("/settings/vision-models", handlers.AuthMiddleware(), handlers.RequireSuperAdmin(), handlers.ListVisionModels)

		auth := api.Group("", handlers.AuthMiddleware(), handlers.CSRouteGuard())
		{
			// Endpoint lama (back-compat) -> beroperasi pada agent default (id 1).
			auth.GET("/wa/status", handlers.GetNumberStatus)
			auth.POST("/wa/connect", handlers.ConnectNumber)
			auth.POST("/wa/logout", handlers.LogoutNumber)
			auth.GET("/handoffs", handlers.ListHandoffs)
			auth.DELETE("/handoffs/:sender", handlers.HoldActiveAccount, handlers.ResumeHandoff)
			auth.GET("/chat-history", handlers.ChatHistory)
			auth.GET("/settings", handlers.GetSettings)
			auth.PUT("/settings", handlers.UpdateSettings)
			auth.GET("/knowledge", handlers.ListKnowledge)
			auth.POST("/knowledge", handlers.CreateKnowledge)
			auth.POST("/knowledge/generate", handlers.GenerateKnowledge)
			auth.POST("/knowledge/import", handlers.ImportKnowledge)
			auth.PUT("/knowledge/:kid", handlers.UpdateKnowledge)
			auth.DELETE("/knowledge/:kid", handlers.DeleteKnowledge)

			// Multi-agent (CS).
			auth.GET("/agents", handlers.ListAgents)
			auth.GET("/agents-status", handlers.AgentStatuses)
			auth.GET("/agent-unread-summary", handlers.AgentUnreadSummary)
			auth.GET("/team/users", handlers.RequireTenantAdmin(), handlers.ListTeamUsers)
			auth.POST("/team/users", handlers.RequireTenantAdmin(), handlers.CreateTeamUser)
			auth.PUT("/team/users/:uid", handlers.RequireTenantAdmin(), handlers.UpdateTeamUser)
			auth.DELETE("/team/users/:uid", handlers.RequireTenantAdmin(), handlers.DeleteTeamUser)
			auth.GET("/team/activity", handlers.RequireTenantAdmin(), handlers.ListCSActivity)
			auth.POST("/agents", handlers.CreateAgent)
			auth.PUT("/agents/:id", handlers.UpdateAgent)
			auth.DELETE("/agents/:id", handlers.DeleteAgent)
			auth.GET("/agents/:id/wa/status", handlers.GetNumberStatus)
			auth.GET("/agents/:id/wa/health", handlers.RequireTenantAdmin(), handlers.GetDeviceHealth)
			auth.POST("/agents/:id/wa/connect", handlers.ConnectNumber)
			auth.POST("/agents/:id/wa/connect-pairing", handlers.ConnectPairingNumber)
			auth.POST("/agents/:id/wa/logout", handlers.LogoutNumber)
			// REST API & webhook per-nomor (kelola key/URL dari dashboard).
			auth.GET("/agents/:id/api", handlers.GetAPISettings)
			auth.GET("/agents/:id/api/queue", handlers.RequireTenantAdmin(), handlers.ListQueuedMessages)
			auth.POST("/agents/:id/api/queue/:message_id/cancel", handlers.RequireTenantAdmin(), handlers.CancelQueuedMessage)
			auth.POST("/agents/:id/api/key", handlers.RotateAPIKey)
			auth.DELETE("/agents/:id/api/key", handlers.RevokeAPIKey)
			auth.PUT("/agents/:id/api/webhook", handlers.SaveWebhook)
			auth.POST("/agents/:id/api/webhook-secret", handlers.RotateWebhookSecret)
			auth.POST("/agents/:id/api/webhook/test", handlers.HoldActiveAccount, handlers.TestWebhook)
			auth.GET("/agents/:id/api/webhook/deliveries", handlers.RequireTenantAdmin(), handlers.ListWebhookDeliveries)
			auth.POST("/agents/:id/api/webhook/deliveries/:delivery_id/retry", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.RetryWebhookDelivery)
			auth.POST("/agents/:id/api/test-message", handlers.HoldActiveAccount, handlers.TestAPIMessage)
			auth.GET("/agents/:id/handoffs", handlers.ListHandoffs)
			auth.GET("/agents/:id/handoff-notifications", handlers.GetHandoffNotificationSettings)
			auth.PUT("/agents/:id/handoff-notifications", handlers.SaveHandoffNotificationSettings)
			auth.DELETE("/agents/:id/handoffs/:sender", handlers.HoldActiveAccount, handlers.ResumeHandoff)
			auth.POST("/agents/:id/handoffs/:sender/claim", handlers.HoldActiveAccount, handlers.ClaimHandoff)
			auth.GET("/agents/:id/chat-history", handlers.ChatHistory)
			auth.GET("/agents/:id/settings", handlers.GetSettings)
			auth.PUT("/agents/:id/settings", handlers.UpdateSettings)
			auth.POST("/agents/:id/setup-wizard", handlers.SetupWizard)
			auth.GET("/agents/:id/knowledge", handlers.ListKnowledge)
			auth.POST("/agents/:id/knowledge", handlers.CreateKnowledge)
			auth.POST("/agents/:id/knowledge/generate", handlers.GenerateKnowledge)
			auth.POST("/agents/:id/knowledge/import", handlers.ImportKnowledge)
			auth.POST("/agents/:id/knowledge/pdf", handlers.ImportKnowledgePDF)
			auth.GET("/agents/:id/ai-readiness", handlers.GetAIReadiness)
			auth.POST("/agents/:id/knowledge/reindex", handlers.ReindexKnowledge)
			auth.POST("/agents/:id/knowledge/bulk-delete", handlers.BulkDeleteKnowledge)
			auth.POST("/agents/:id/knowledge/bulk-review", handlers.BulkReviewKnowledge)
			auth.PUT("/agents/:id/knowledge/:kid", handlers.UpdateKnowledge)
			auth.POST("/agents/:id/knowledge/:kid/review", handlers.ReviewKnowledge)
			auth.DELETE("/agents/:id/knowledge-all", handlers.DeleteAllKnowledge)
			auth.DELETE("/agents/:id/knowledge/:kid", handlers.DeleteKnowledge)

			// Latih AI dari website: crawl (background) -> pilih halaman -> embed jadi knowledge.
			auth.POST("/agents/:id/crawl", handlers.StartCrawl)
			auth.GET("/agents/:id/crawl", handlers.LatestCrawl)
			auth.GET("/agents/:id/crawl/:jobId", handlers.CrawlStatus)
			auth.POST("/agents/:id/crawl/:jobId/train", handlers.TrainCrawlPages)
			auth.POST("/agents/:id/crawl/:jobId/train/stop", handlers.StopTraining)
			auth.GET("/agents/:id/knowledge-usage", handlers.KnowledgeUsage)
			auth.POST("/agents/:id/persona/regenerate", handlers.RegeneratePersona)

			// Fitur jualan: simulator, analitik, inbox.
			auth.POST("/agents/:id/test-chat", handlers.TestChat)
			auth.GET("/agents/:id/test-chat/logs/:turnID", handlers.GetSimulationLog)
			auth.GET("/agents/:id/test-chat/logs/:turnID/events", handlers.StreamSimulationLog)
			auth.POST("/agents/:id/test-chat/logs/:turnID/correction", handlers.SaveSimulationCorrection)
			auth.POST("/agents/:id/test-chat/logs/:turnID/feedback", handlers.SaveSimulationFeedback)
			auth.GET("/agents/:id/analytics", handlers.AgentAnalytics)
			auth.GET("/agents/:id/ai-metrics", handlers.AgentAIMetrics)
			auth.GET("/agents/:id/contacts", handlers.InboxContacts)
			auth.GET("/agents/:id/contacts/preview", handlers.HoldActiveAccount, handlers.InboxContactPreview)
			auth.GET("/agents/:id/conversation-work", handlers.ListConversationWork)
			auth.GET("/agents/:id/pinned-messages", handlers.ListPinnedMessages)
			auth.POST("/agents/:id/conversation-work/:sender", handlers.HoldActiveAccount, handlers.ChangeConversationWork)
			auth.PUT("/agents/:id/conversation-work-settings", handlers.RequireTenantAdmin(), handlers.UpdateConversationSLA)
			auth.GET("/agents/:id/conversation", handlers.InboxConversation)
			auth.POST("/agents/:id/inbox/search", handlers.HoldActiveAccount, handlers.InboxSearch)
			auth.POST("/agents/:id/inbox/delivery-status", handlers.HoldActiveAccount, handlers.InboxDeliveryStatus)
			auth.GET("/agents/:id/inbox/events", handlers.InboxEvents)
			auth.GET("/inbox/events", handlers.InboxEventsMultiplex)
			auth.GET("/agents/:id/inbox/incoming-cursor", handlers.InboxIncomingCursor)
			auth.POST("/agents/:id/inbox/client-debug", handlers.InboxClientDebug)
			auth.GET("/agents/:id/link-preview", handlers.LinkPreview)
			auth.POST("/agents/:id/conversation/read", handlers.HoldActiveAccount, handlers.MarkInboxConversationRead)
			auth.GET("/agents/:id/inbox/message-info", handlers.HoldActiveAccount, handlers.InboxMessageInfo)
			auth.GET("/agents/:id/inbox/call-log", handlers.HoldActiveAccount, handlers.InboxCallLog)
			auth.GET("/agents/:id/inbox/account-info", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxAccount)
			auth.POST("/agents/:id/inbox/account-info", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxAccount)
			auth.GET("/agents/:id/inbox/channels/media", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxChannelMedia)
			auth.GET("/agents/:id/inbox/channels", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxChannels)
			auth.POST("/agents/:id/inbox/channels", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxChannels)
			auth.GET("/agents/:id/inbox/peer", handlers.HoldActiveAccount, handlers.InboxPeer)
			auth.GET("/agents/:id/inbox/customer", handlers.HoldActiveAccount, handlers.InboxCustomer)
			auth.GET("/agents/:id/inbox/group-members", handlers.HoldActiveAccount, handlers.InboxMentionMembers)
			auth.GET("/agents/:id/inbox/group-intro", handlers.HoldActiveAccount, handlers.InboxGroupIntro)
			auth.POST("/agents/:id/inbox/group-invite", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxGroupInvite)
			auth.GET("/agents/:id/inbox/group", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxGroupAdmin)
			auth.POST("/agents/:id/inbox/group", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxGroupAdmin)
			auth.GET("/agents/:id/inbox/interactive", handlers.HoldActiveAccount, handlers.InboxInteractiveOptions)
			auth.GET("/agents/:id/inbox/scheduled", handlers.HoldActiveAccount, handlers.ListInboxJobs)
			auth.POST("/agents/:id/inbox/scheduled", handlers.HoldActiveAccount, handlers.ChangeInboxJob)
			auth.POST("/agents/:id/inbox/draft", handlers.HoldActiveAccount, handlers.InboxFollowUpDraft)
			auth.GET("/agents/:id/inbox/calls", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxCallSettings)
			auth.PUT("/agents/:id/inbox/calls", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxCallSettings)
			auth.GET("/agents/:id/inbox/expiry", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.ChatExpiry)
			auth.POST("/agents/:id/inbox/expiry", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.SetChatExpiry)
			auth.POST("/agents/:id/inbox/delete-for-me", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.DeleteInboxMessageForMe)
			auth.POST("/agents/:id/inbox/contact", handlers.HoldActiveAccount, handlers.SaveInboxContact)
			auth.GET("/agents/:id/inbox/blocked", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.InboxBlockedContacts)
			auth.POST("/agents/:id/inbox/block", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.SetInboxBlocked)
			auth.POST("/agents/:id/messages/:cid/poll-vote", handlers.HoldActiveAccount, handlers.SendInboxPollVote)
			auth.POST("/agents/:id/messages/:cid/played", handlers.HoldActiveAccount, handlers.MarkInboxAudioPlayed)
			auth.POST("/agents/:id/inbox/read", handlers.HoldActiveAccount, handlers.SetInboxChatRead)
			auth.POST("/agents/:id/inbox/pin", handlers.HoldActiveAccount, handlers.SetInboxChatPinned)
			auth.POST("/agents/:id/inbox/star", handlers.HoldActiveAccount, handlers.SetInboxMessagesStarred)
			auth.POST("/agents/:id/inbox/archive", handlers.HoldActiveAccount, handlers.SetInboxChatArchived)
			auth.GET("/agents/:id/history-sync", handlers.GetHistorySyncStatus)
			auth.POST("/agents/:id/history-sync", handlers.HoldActiveAccount, handlers.RequestHistorySync)
			auth.DELETE("/agents/:id/conversation", handlers.HoldActiveAccount, handlers.DeleteInboxConversation)
			auth.POST("/agents/:id/inbox/reset", handlers.HoldActiveAccount, handlers.ResetAgentInbox)
			auth.GET("/agents/:id/conversation/brief", handlers.GetConversationBrief)
			auth.POST("/agents/:id/conversation/brief", handlers.RefreshConversationBrief)
			auth.POST("/agents/:id/send", handlers.HoldActiveAccount, handlers.InboxSend)
			auth.POST("/agents/:id/send-media", handlers.HoldActiveAccount, handlers.InboxSendMedia)
			auth.POST("/agents/:id/messages/:cid/analyze", handlers.HoldActiveAccount, handlers.ReanalyzeInboxImage)
			auth.POST("/agents/:id/typing", handlers.HoldActiveAccount, handlers.ChatPresence)
			auth.DELETE("/agents/:id/messages/:msgId", handlers.HoldActiveAccount, handlers.RevokeMessage)
			auth.POST("/agents/:id/messages/:cid/edit", handlers.HoldActiveAccount, handlers.EditInboxMessage)
			auth.POST("/agents/:id/messages/:cid/pin", handlers.HoldActiveAccount, handlers.PinInboxMessage)
			auth.POST("/agents/:id/messages/:cid/reaction", handlers.HoldActiveAccount, handlers.SendInboxReaction)
			auth.GET("/agents/:id/auto-replies", handlers.ListAutoReplies)
			auth.POST("/agents/:id/auto-replies", handlers.CreateAutoReply)
			auth.PUT("/agents/:id/auto-replies/:rid", handlers.UpdateAutoReply)
			auth.DELETE("/agents/:id/auto-replies/:rid", handlers.DeleteAutoReply)
			auth.GET("/agents/:id/flow", handlers.GetFlow)
			auth.POST("/agents/:id/flow", handlers.SaveFlow)
			auth.POST("/agents/:id/flow/preview", handlers.PreviewFlow)
			auth.POST("/agents/:id/flow/images", handlers.UploadFlowImage)
			auth.GET("/agents/:id/templates", handlers.ListTemplates)
			auth.GET("/agents/:id/inbox/quick-replies", handlers.HoldActiveAccount, handlers.InboxQuickReplies)
			auth.POST("/agents/:id/inbox/quick-replies/sync", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.SyncInboxQuickReplies)
			auth.POST("/agents/:id/inbox/quick-replies", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.CreateInboxQuickReply)
			auth.POST("/agents/:id/templates", handlers.CreateTemplate)
			auth.PUT("/agents/:id/templates/:tid", handlers.UpdateTemplate)
			auth.DELETE("/agents/:id/templates/:tid", handlers.DeleteTemplate)
			auth.GET("/agents/:id/templates/:tid/media", handlers.DownloadTemplateMedia)
			auth.GET("/agents/:id/crm/contacts", handlers.ListSavedContacts)
			auth.GET("/agents/:id/crm/ad-leads", handlers.AdLeadReport)
			auth.POST("/agents/:id/crm/contacts", handlers.CreateSavedContact)
			auth.PUT("/agents/:id/crm/contacts/:cid", handlers.UpdateSavedContact)
			auth.DELETE("/agents/:id/crm/contacts/:cid", handlers.DeleteSavedContact)
			auth.POST("/agents/:id/crm/contacts/bulk-tag", handlers.BulkTagSavedContacts)
			auth.POST("/agents/:id/crm/contacts/bulk-stage", handlers.BulkStageSavedContacts)
			auth.POST("/agents/:id/crm/contacts/import", handlers.ImportSavedContacts)
			auth.POST("/agents/:id/crm/contacts/bulk-delete", handlers.BulkDeleteSavedContacts)
			auth.GET("/agents/:id/follow-ups", handlers.ListFollowUps)
			auth.GET("/follow-up-reminders", handlers.ListFollowUpReminders)
			auth.POST("/follow-up-reminders/claim", handlers.ClaimFollowUpReminders)
			auth.POST("/follow-up-reminders/:taskID/snooze", handlers.SnoozeFollowUpReminder)
			auth.GET("/agents/:id/follow-up-notifications", handlers.GetFollowUpNotificationSettings)
			auth.PUT("/agents/:id/follow-up-notifications", handlers.SaveFollowUpNotificationSettings)
			auth.GET("/agents/:id/follow-up-tasks", handlers.ListFollowUpTasks)
			auth.POST("/agents/:id/follow-up-tasks", handlers.HoldActiveAccount, handlers.CreateFollowUpTask)
			auth.GET("/agents/:id/follow-up-tasks/:taskID", handlers.GetFollowUpTask)
			auth.GET("/agents/:id/follow-up-tasks/:taskID/file", handlers.GetFollowUpTaskFile)
			auth.PUT("/agents/:id/follow-up-tasks/:taskID", handlers.HoldActiveAccount, handlers.UpdateFollowUpTask)
			auth.POST("/agents/:id/follow-up-tasks/:taskID/finish", handlers.HoldActiveAccount, handlers.FinishFollowUpTask)
			auth.POST("/agents/:id/follow-up-tasks/:taskID/draft", handlers.HoldActiveAccount, handlers.GenerateFollowUpTaskDraft)
			auth.POST("/agents/:id/follow-up-tasks/:taskID/send", handlers.HoldActiveAccount, handlers.SendFollowUpTask)
			auth.POST("/agents/:id/follow-ups", handlers.CreateFollowUp)
			auth.PUT("/agents/:id/follow-ups/:fid", handlers.UpdateFollowUp)
			auth.DELETE("/agents/:id/follow-ups/:fid", handlers.DeleteFollowUp)
			auth.POST("/agents/:id/follow-ups/:fid/enroll", handlers.HoldActiveAccount, handlers.EnrollFollowUp)

			// Katalog produk.
			auth.GET("/agents/:id/interactive-replies", handlers.InteractiveReplies)
			auth.PUT("/agents/:id/interactive-replies", handlers.InteractiveReplies)
			auth.GET("/agents/:id/products", handlers.ListProducts)
			auth.POST("/agents/:id/products", handlers.CreateProduct)
			auth.POST("/agents/:id/products/generate-ai", handlers.GenerateProductAIContent)
			auth.PUT("/agents/:id/products/:pid", handlers.UpdateProduct)
			auth.DELETE("/agents/:id/products/:pid", handlers.DeleteProduct)
			auth.POST("/agents/:id/products/:pid/send", handlers.HoldActiveAccount, handlers.SendProduct)
			auth.GET("/agents/:id/product-orders", handlers.ListProductOrders)
			auth.GET("/agents/:id/ai-forms", handlers.ListAIForms)
			auth.POST("/agents/:id/ai-forms", handlers.CreateAIForm)
			auth.PUT("/agents/:id/ai-forms/:fid", handlers.UpdateAIForm)
			auth.DELETE("/agents/:id/ai-forms/:fid", handlers.DeleteAIForm)
			auth.GET("/agents/:id/ai-form-submissions", handlers.ListAIFormSubmissions)
			auth.GET("/agents/:id/broadcast/consent-summary", handlers.BroadcastConsentSummary)
			auth.POST("/agents/:id/broadcast", handlers.HoldActiveAccount, handlers.CreateBroadcast)
			auth.POST("/agents/:id/broadcast/rotation-test", handlers.TestBroadcastRotation)
			auth.GET("/agents/:id/broadcasts", handlers.ListBroadcasts)
			auth.GET("/agents/:id/broadcasts/:bid", handlers.BroadcastDetail)
			auth.POST("/agents/:id/broadcasts/:bid/cancel", handlers.CancelBroadcast)
			auth.POST("/agents/:id/broadcasts/:bid/resume", handlers.HoldActiveAccount, handlers.ResumeBroadcast)
			auth.GET("/agents/:id/chat-contacts", handlers.ChatContacts)
			auth.GET("/agents/:id/wa-contacts", handlers.HoldActiveAccount, handlers.WAContacts)
			auth.POST("/agents/:id/check-numbers", handlers.CheckNumbersOnWA)
			auth.GET("/agents/:id/groups", handlers.HoldActiveAccount, handlers.Groups)
			auth.GET("/agents/:id/group-details", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.GroupDetails)
			auth.GET("/agents/:id/group-presets", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.GroupPresets)
			auth.PUT("/agents/:id/group-presets", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.GroupPresets)
			auth.DELETE("/agents/:id/group-presets", handlers.RequireTenantAdmin(), handlers.HoldActiveAccount, handlers.GroupPresets)
			auth.GET("/agents/:id/group-members", handlers.GroupMembers)
			auth.GET("/agents/:id/group-config", handlers.GroupConfig)
			auth.PUT("/agents/:id/group-config", handlers.SaveGroupConfig)
			auth.GET("/agents/:id/group-moderation", handlers.GroupModeration)
			auth.POST("/agents/:id/group-moderation/:logid/confirm-kick", handlers.ConfirmKick)
			auth.POST("/agents/:id/group-moderation/:logid/dismiss", handlers.DismissModeration)
			auth.GET("/agents/:id/labels", handlers.Labels)
			auth.POST("/agents/:id/labels/sync", handlers.SyncLabels)
			auth.GET("/agents/:id/label-contacts", handlers.LabelContacts)
			auth.GET("/agents/:id/labels/capability", handlers.LabelCapability)
			auth.GET("/agents/:id/chat-labels", handlers.ChatLabels)
			auth.POST("/agents/:id/chat-labels", handlers.SetChatLabel)
			auth.POST("/agents/:id/labels/create", handlers.CreateLabel)
			auth.POST("/agents/:id/labels/remove-members", handlers.RemoveLabelMembers)
			auth.POST("/agents/:id/schedule", handlers.HoldActiveAccount, handlers.CreateSchedule)
			auth.GET("/agents/:id/schedules", handlers.ListSchedules)
			auth.DELETE("/agents/:id/schedule/:sid", handlers.CancelSchedule)
			auth.POST("/agents/:id/status", handlers.HoldActiveAccount, handlers.CreateStatus)
			auth.GET("/agents/:id/statuses", handlers.ListStatuses)
			auth.DELETE("/agents/:id/status/:sid", handlers.CancelStatus)
		}
	}

	return r
}
