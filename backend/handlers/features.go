// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var profilePictureCache sync.Map

type profilePictureCacheEntry struct {
	URL       string
	ExpiresAt time.Time
}

// TestChat menjalankan AI agent tanpa WhatsApp (simulator "coba chat" di dashboard).
// Pipeline diselaraskan dengan production: routing produk/form, shipping, dan kebijakan eskalasi.
func TestChat(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		TurnID         string            `json:"turn_id"`
		SessionID      string            `json:"session_id"`
		Message        string            `json:"message"`
		ServiceSession *aiFormSimulation `json:"service_session"`
		History        []struct {
			Role  string                       `json:"role"` // "user" | "bot"
			Text  string                       `json:"text"`
			Image *services.ChatImageReference `json:"image"`
		} `json:"history"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 128*1024)
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Message) == "" || len([]rune(req.Message)) > 8000 {
		c.JSON(400, gin.H{"error": "Isi pesan simulasi, maksimal 8.000 karakter, dengan riwayat tidak melebihi 128 KB."})
		return
	}
	// Simulator multi-turn: pakai riwayat dari frontend (tanpa menyentuh ChatHistory asli/analytics).
	var history []models.ChatHistory
	hist := req.History
	if len(hist) > 40 {
		hist = hist[len(hist)-40:]
	}
	for _, h := range hist {
		switch h.Role {
		case "user":
			history = append(history, models.ChatHistory{Message: h.Text})
		case "bot":
			row := models.ChatHistory{Reply: h.Text}
			if h.Image != nil {
				row.MediaType, row.AIImageJSON = "image", h.Image.SimulationHistoryJSON()
			}
			history = append(history, row)
		}
	}
	// Samakan budget konteks teks dengan production; jangan menyertakan media.
	newestFirst := make([]models.ChatHistory, len(history))
	for i := range history {
		newestFirst[len(history)-1-i] = history[i]
	}
	history = services.SelectChatContext(newestFirst, services.RecentChatTokenBudget)

	var agent models.Agent
	database.DB.First(&agent, id)
	diagnostic, turnID, sessionID, ok := startSimulationLog(c, agent, req.TurnID, req.SessionID, req.Message, history)
	if !ok {
		return
	}
	defer diagnostic.Finish("interrupted", map[string]any{"issue": "request_interrupted"})
	respond := func(code int, body gin.H) { respondSimulation(c, diagnostic, turnID, sessionID, code, body) }
	const exampleNumber = "628000000000"
	template := services.RenderHandoffTemplate(agent.HandoffMessage, "", agent.Name, exampleNumber)
	reason, customHandoffRequired := configuredHandoff(agent, req.Message, true)
	if reason != "" {
		notice := services.ConfiguredHandoffReply(agent.HandoffMessage, reason, "", agent.Name, exampleNumber)
		respond(200, gin.H{"reply": notice, "escalate": true, "handoff_reason": reason, "tool_calls": 0, "response_kind": "handoff", "response_chars": len([]rune(notice))})
		return
	}
	prompt := agent.SystemPrompt
	if prompt == "" {
		prompt = "Kamu adalah asisten AI yang ramah. Jawab dalam bahasa Indonesia."
	}
	tone := agent.Tone
	if tone == "" {
		tone = "ramah"
	}
	// Memory per-kontak tidak dipakai di simulator (tidak ada nomor pengirim nyata).
	start := time.Now()
	diagnostic.Record("routing_started", "", "running", nil)
	var simResult aiFormRuntimeResult
	simState := req.ServiceSession
	if !customHandoffRequired {
		simResult, simState = simulateAIForm(c.Request.Context(), agent, simState, req.Message, false, history)
	}
	if simResult.handled {
		kind := "workflow"
		if simResult.handoff {
			simResult.reply = workflowHandoffNotice(simResult.reply, services.ConfiguredHandoffReply(agent.HandoffMessage, "needs_review", "", agent.Name, exampleNumber))
			kind = "handoff"
		}
		respond(200, gin.H{"reply": simResult.reply, "escalate": simResult.handoff, "service_session": simState, "retrieval_mode": "service_simulation", "response_kind": kind, "response_chars": len([]rune(simResult.reply)), "latency_ms": time.Since(start).Milliseconds()})
		return
	}
	routingText := workflowCustomerText(req.Message, history)
	var workflow services.WorkflowOption
	if !customHandoffRequired && simResult.context == "" {
		if out := renderInteractive(agent, req.Message, ""); out != nil {
			respond(200, gin.H{"reply": out.Text, "response_kind": "workflow", "retrieval_mode": "interactive", "response_chars": len([]rune(out.Text)), "tool_calls": 0})
			return
		}
		if notice := explicitCodeEdit(agent, testAITurnSender, routingText, true); notice != "" {
			respond(200, gin.H{"reply": notice, "response_kind": "workflow", "retrieval_mode": "service_simulation", "response_chars": len([]rune(notice)), "tool_calls": 0})
			return
		}
		workflow = suggestedWorkflow(id, routingText)
	}
	shippingCtx := ""
	if !customHandoffRequired {
		shippingCtx = maybeBuildShippingContext(agent, req.Message, history)
	}
	usedShippingTool := strings.Contains(shippingCtx, "ONGKIR_")
	turnError := shippingTurnError(shippingCtx)
	diagnostic.Record("routing_completed", "", "completed", map[string]any{"shipping_tool_used": usedShippingTool, "shipping_issue": turnError})
	diagnostic.Record("ai_started", "", "running", nil)
	chatResult, err := services.ChatWithKnowledge(id, prompt, tone, req.Message, history, services.ChatOptions{Workflow: workflow, Context: c.Request.Context(), DryRun: true, ShippingContext: shippingCtx, LatestCustomerMessage: req.Message, ServiceContext: simResult.context, RequiredHandoff: simResult.requiredHandoff || customHandoffRequired})
	chatResult.EnforceCurrentKnowledge(c.Request.Context(), id)
	if customHandoffRequired {
		chatResult.RequireCustomHandoff()
	}
	reply := chatResult.Reply
	escalate := chatResult.Escalate
	model := chatResult.Model
	knowledgeCount := chatResult.Trace.KnowledgeUsedCount
	trace := chatResult.Trace
	if err != nil {
		latencyMs := time.Since(start).Milliseconds()
		if turnError != "" {
			turnError += "; "
		}
		turnError += "ai: " + err.Error()
		diagnostic.Record("handoff_fallback", "", "error", map[string]any{"issue": chatResult.HandoffReason})
		notice := chatResult.HandoffMessageWithNotice(template)
		logAITurn(id, testAITurnSender, req.Message, notice, model, knowledgeCount, usedShippingTool, true, turnError, latencyMs, trace)
		respond(200, gin.H{"reply": notice, "escalate": true, "response_kind": "handoff", "response_chars": len([]rune(notice)), "model": model, "provider": trace.Provider, "handoff_reason": chatResult.HandoffReason, "tool_names": trace.ToolNames, "tool_calls": trace.ToolCalls, "answer_check_issue": trace.AnswerCheckIssue, "latency_ms": latencyMs})
		return
	}
	reply, escalate, turnError = applyEscalationPolicy(id, prompt, tone, req.Message, history, reply, escalate, turnError)
	if escalate {
		reply = chatResult.HandoffMessageWithNotice(template)
	}
	// Preview service routing without writing real sessions/submissions.
	if !escalate && simResult.context == "" {
		previewWorkflow := func(productID, formID uint) {
			preview, state := simulateAIForm(c.Request.Context(), agent, &aiFormSimulation{FormID: formID, ProductID: productID, Data: map[string]string{}, Status: "collecting"}, req.Message, true, history)
			preview = renderAIFormConversation(c.Request.Context(), agent, preview, req.Message, history, true, "")
			if preview.handoff {
				preview.reply = workflowHandoffNotice(preview.reply, services.ConfiguredHandoffReply(agent.HandoffMessage, "needs_review", "", agent.Name, exampleNumber))
			}
			reply, escalate, simState = preview.reply, preview.handoff, state
		}
		if productID, found, valid := productDirectiveID(reply); found {
			if _, ok := resolveProductStart(id, productID, routingText); valid && ok {
				previewWorkflow(productID, 0)
			} else {
				reply = productClarification
			}
		} else if _, found, valid := editProductDirectiveID(reply); found {
			reply = orderCodeQuestion
			if valid && canEditAIForm(routingText) {
				reply = orderNotFound
			}
		} else if _, found, valid := parseEditAIFormDirective(reply); found {
			if valid && canEditAIForm(routingText) {
				reply = serviceMissingSubmission
			} else {
				reply = serviceClarification
			}
		} else if strings.Contains(strings.ToUpper(reply), "START_FORM") {
			if form, ok := resolveServiceStart(id, reply, routingText); ok {
				previewWorkflow(0, form.ID)
			} else {
				reply = serviceClarification
			}
		} else if product, ok := matchProductFromFreeCollection(id, req.Message, reply); ok {
			if messageHasEditIntent(req.Message) {
				reply = orderNotFound
			} else {
				previewWorkflow(product.ID, 0)
			}
		} else if form, ok := matchFreeAIForm(id, req.Message, reply); ok {
			if messageHasEditIntent(req.Message) {
				reply = serviceMissingSubmission
			} else {
				previewWorkflow(0, form.ID)
			}
		} else if unconfiguredFormRequest(reply) {
			reply = serviceClarification
		}
	}
	latencyMs := time.Since(start).Milliseconds()
	logAITurn(id, testAITurnSender, req.Message, reply, model, knowledgeCount, usedShippingTool, escalate, turnError, latencyMs, trace)

	responseKind := "answer"
	if reply != chatResult.Reply {
		responseKind = "workflow"
	}
	if escalate {
		responseKind = "handoff"
	}
	reply = services.LinkifyWhatsApp(reply, agent.Number) // nomor WA jadi tautan klik (kecuali nomor sendiri)

	var imageURL string
	if chatResult.AttachmentPath != "" {
		token := issueMediaToken(currentTenantID(c), id)
		if token != "" {
			if chatResult.AttachmentSrc == "product" && chatResult.AttachmentID > 0 {
				imageURL = fmt.Sprintf("/api/agents/%d/products/%d/image?token=%s", id, chatResult.AttachmentID, token)
			} else if chatResult.AttachmentSrc == "knowledge" && chatResult.AttachmentID > 0 {
				imageURL = fmt.Sprintf("/api/agents/%d/knowledge/%d/image?token=%s", id, chatResult.AttachmentID, token)
			}
		}
	}

	respond(200, gin.H{
		"reply": reply, "escalate": escalate, "model": model, "service_session": simState,
		"latency_ms":                 latencyMs,
		"provider":                   trace.Provider,
		"image_url":                  imageURL,
		"image":                      chatResult.ImageReference(),
		"knowledge_count":            knowledgeCount,
		"retrieval_mode":             trace.RetrievalMode,
		"retrieval_query":            trace.RetrievalQuery,
		"top_similarity":             trace.TopSimilarity,
		"answer_overlap":             trace.AnswerOverlap,
		"product_ids":                trace.ProductIDs,
		"knowledge_ids":              trace.KnowledgeIDs,
		"grounding_retried":          trace.GroundingRetried,
		"grounding_fallback":         trace.GroundingFallback,
		"response_policy":            trace.ResponsePolicy,
		"response_retried":           trace.ResponseRetried,
		"response_chars":             len([]rune(reply)),
		"response_mode":              trace.ResponseMode,
		"response_preference_source": trace.ResponsePreferenceSource,
		"response_max_chars":         trace.ResponseMaxChars,
		"response_validated":         trace.ResponseValidated && responseKind == "answer",
		"response_kind":              responseKind,
		"answer_check_issue":         trace.AnswerCheckIssue,
		"answer_kind":                trace.AnswerKind,
		"answer_sources":             trace.AnswerSources,
		"answer_products":            trace.AnswerProducts,
		"tool_names":                 trace.ToolNames, "tool_calls": trace.ToolCalls, "handoff_reason": chatResult.HandoffReason,
	})
}

// AgentAnalytics mengembalikan ringkasan + tren 7 hari untuk satu agent.
func AgentAnalytics(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var totalIn, aiReplies, humanReplies, contacts, openHandoffs int64
	database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND message <> '' AND COALESCE(media_type, '') <> 'system'", id).Count(&totalIn)
	database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND reply <> '' AND from_human = ?", id, false).Count(&aiReplies)
	database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND from_human = ? AND COALESCE(media_type, '') NOT IN ('call', 'system')", id, true).Count(&humanReplies)
	database.DB.Model(&models.ChatHistory{}).Where("agent_id = ?", id).Distinct("sender").Count(&contacts)
	database.DB.Model(&models.Handoff{}).Where("agent_id = ?", id).Count(&openHandoffs)

	pct := 0
	if totalIn > 0 {
		pct = int(aiReplies * 100 / totalIn)
	}

	// Tren pesan masuk 7 hari terakhir.
	type dayRow struct {
		Day string
		Cnt int
	}
	var rows []dayRow
	since := time.Now().AddDate(0, 0, -6).Format("2006-01-02")
	database.DB.Model(&models.ChatHistory{}).
		Select("DATE_FORMAT(created_at, '%Y-%m-%d') as day, COUNT(*) as cnt").
		Where("agent_id = ? AND message <> '' AND COALESCE(media_type, '') <> 'system' AND created_at >= ?", id, since+" 00:00:00").
		Group("day").Scan(&rows)
	counts := map[string]int{}
	for _, r := range rows {
		counts[r.Day] = r.Cnt
	}
	trend := make([]gin.H, 0, 7)
	for i := 6; i >= 0; i-- {
		d := time.Now().AddDate(0, 0, -i).Format("2006-01-02")
		trend = append(trend, gin.H{"day": d, "count": counts[d]})
	}

	c.JSON(200, gin.H{
		"total_incoming": totalIn,
		"ai_replies":     aiReplies,
		"human_replies":  humanReplies,
		"contacts":       contacts,
		"open_handoffs":  openHandoffs,
		"ai_handled_pct": pct,
		"trend":          trend,
	})
}

type inboxContactPreview struct {
	reaction bool
	text     string
	at       time.Time
	outgoing bool
	delivery string
}

// Daftar chat dan tooltip harus memilih pesan atau reaksi yang sama. Batasi
// kedua kueri ke satu chat untuk hover, tanpa membuka chat atau mengubah status baca.
func inboxContactPreviews(db *gorm.DB, id uint, onlySender string) (map[string]inboxContactPreview, error) {
	return inboxPreviewsFor(db, id, onlySender, nil)
}
func inboxPreviewsFor(db *gorm.DB, id uint, onlySender string, senders []string) (map[string]inboxContactPreview, error) {
	previews := make(map[string]inboxContactPreview)
	type rawContactRow struct {
		ParticipantName string
		ParticipantJID  string
		Sender          string
		CreatedAt       time.Time
		Message         string
		Reply           string
		MediaType       string
		Revoked         bool
		DeliveryStatus  string
		WAMsgID         string
	}
	{
		var rawRows []rawContactRow
		// One indexed top-row lookup per thread, in one round trip. Equal
		// timestamps are resolved by id; no GROUP BY scan of the history.
		query := `
			SELECT ch.sender, ch.created_at, ch.message, ch.reply, ch.media_type, ch.revoked, ch.delivery_status, ch.wa_msg_id, ch.participant_name, ch.participant_j_id
			FROM inbox_read_states state
			JOIN chat_histories ch ON ch.id = (
				SELECT latest.id FROM chat_histories latest
				WHERE latest.agent_id = state.agent_id AND latest.sender = state.sender AND COALESCE(latest.media_type,'') <> 'deleted_for_me'
				ORDER BY latest.created_at DESC, latest.id DESC LIMIT 1
			)
			WHERE state.agent_id = ? AND state.last_msg_at IS NOT NULL
		`
		args := []any{id}
		if onlySender != "" {
			query += " AND state.sender = ?"
			args = append(args, onlySender)
		} else if senders != nil {
			query += " AND state.sender IN ?"
			args = append(args, senders)
		}
		if err := db.Raw(query, args...).Scan(&rawRows).Error; err != nil {
			return nil, err
		}
		ctx := db.Statement.Context
		var participants []string
		for _, raw := range rawRows {
			if services.IsGroupJID(raw.Sender) && raw.ParticipantJID != "" && raw.Message != "" && raw.MediaType != "system" {
				participants = append(participants, raw.ParticipantJID)
			}
		}
		wa := services.WA(id)
		authors := wa.CachedParticipantNames(ctx, participants)
		display := wa.GroupDisplay()
		for _, raw := range rawRows {
			if _, exists := previews[raw.Sender]; exists {
				continue
			}
			msg := "Pesan ini dihapus"
			if !raw.Revoked {
				msg = strings.TrimSpace(raw.Message)
				if msg == "" {
					msg = strings.TrimSpace(raw.Reply)
				}
				if raw.MediaType == services.MediaViewOnce {
					switch msg {
					case services.ViewOnceLabel("image"), services.ViewOnceLabel("video"), services.ViewOnceLabel("audio"):
					default:
						msg = services.ViewOnceLabel("")
					}
				}
				if msg == "" && raw.MediaType == "call" {
					msg = "☎ Panggilan WhatsApp"
				}
				if msg == "" && raw.MediaType != "" {
					msg = "[" + raw.MediaType + "]"
				}
			}
			if services.IsGroupJID(raw.Sender) && raw.MediaType != "system" && !raw.Revoked {
				if raw.Message != "" {
					author := authors[raw.ParticipantJID]
					saved := strings.TrimSpace(raw.ParticipantName)
					if author == "" {
						author = saved
					}
					if author != "" {
						prefix := saved
						if prefix == "" {
							prefix = author
						}
						msg = author + ": " + strings.TrimPrefix(msg, prefix+": ")
					}
				}
				msg = display.Preview(ctx, msg)
			}
			preview := inboxContactPreview{text: msg, at: raw.CreatedAt}
			// Centang daftar chat mengikuti bubble: hanya pesan keluar yang
			// membawa status, pesan terhapus tidak.
			if !raw.Revoked && strings.TrimSpace(raw.Message) == "" {
				preview.outgoing = true
				preview.delivery = strings.TrimSpace(raw.DeliveryStatus)
			}
			previews[raw.Sender] = preview
		}
	}
	// Reaksi emoji adalah aktivitas terakhir thread di WhatsApp (mengalahkan
	// pratinjau pesan dan mengangkat urutan). Tampilkan format WhatsApp:
	// "~Nama bereaksi 👍 pada: "cuplikan"" untuk grup.
	{
		var reacts []models.MessageReaction
		reactions := db.Where("agent_id = ? AND emoji <> ''", id).Order("created_at DESC, id DESC")
		if onlySender != "" {
			reactions = reactions.Where("sender = ?", onlySender).Limit(1)
		} else if senders != nil {
			reactions = reactions.Where("sender IN ?", senders)
		}
		if err := reactions.Find(&reacts).Error; err != nil {
			// Keep the message preview available if optional reaction history is unavailable.
			return previews, nil
		}
		seenReaction := make(map[string]bool, len(reacts))
		targetIDs := make([]string, 0, len(reacts))
		winners := make(map[string]models.MessageReaction, len(reacts))
		for _, react := range reacts {
			if seenReaction[react.Sender] {
				continue
			}
			seenReaction[react.Sender] = true
			if localMax, ok := previews[react.Sender]; ok && !react.CreatedAt.After(localMax.at) {
				continue
			}
			winners[react.Sender] = react
			targetIDs = append(targetIDs, react.WAMsgID)
		}
		if len(winners) > 0 {
			snippets := make(map[string]string, len(targetIDs))
			var targets []models.ChatHistory
			targetsQuery := db.Select("id", "sender", "wa_msg_id", "message", "reply", "media_type", "revoked").
				Where("agent_id = ? AND wa_msg_id IN ?", id, targetIDs)
			if onlySender != "" {
				targetsQuery = targetsQuery.Where("sender = ?", onlySender)
			}
			if err := targetsQuery.Find(&targets).Error; err != nil {
				// Keep the message preview available if optional reaction history is unavailable.
				return previews, nil
			}
			enrichInboxMedia(db, id, onlySender, targets)
			for _, target := range targets {
				text := strings.TrimSpace(target.Message)
				if text == "" {
					text = strings.TrimSpace(target.Reply)
				}
				if target.Revoked {
					text = "Pesan ini dihapus"
				} else if target.MediaType == services.MediaViewOnce {
					text = "Media sekali lihat"
				} else if target.MediaType == "audio" {
					text = "🎤 Pesan suara"
					if target.AudioSeconds > 0 {
						text = fmt.Sprintf("🎤 %d:%02d", target.AudioSeconds/60, target.AudioSeconds%60)
					}
				}
				if text == "" {
					switch target.MediaType {
					case "image":
						text = "Foto"
					case "video":
						text = "Video"
					case "document":
						text = "Dokumen"
					case "sticker":
						text = "Stiker"
					case "audio":
						text = "Pesan suara"
					default:
						text = "pesan"
					}
				}
				snippets[target.Sender+"\x00"+target.WAMsgID] = text
			}
			for senderKey, react := range winners {
				label := "Bereaksi"
				if services.IsGroupJID(senderKey) && react.Reactor != "me" {
					who := strings.TrimSpace(react.ReactorName)
					if who == "" {
						who = "+" + react.Reactor
					}
					label = "~" + who + " bereaksi"
				}
				snippet := snippets[senderKey+"\x00"+react.WAMsgID]
				preview := previews[senderKey]
				preview.text = label + " " + react.Emoji
				if snippet != "" {
					preview.text += fmt.Sprintf(" pada: \"%s\"", snippet)
				}
				preview.at, preview.reaction = react.CreatedAt, true
				preview.outgoing = false
				preview.delivery = ""
				previews[senderKey] = preview
			}
		}
	}

	return previews, nil
}

func InboxContactPreview(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := strings.TrimSpace(c.Query("sender"))
	if sender == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}
	previews, err := inboxContactPreviews(database.DB.WithContext(c.Request.Context()), id, sender)
	if err != nil {
		c.JSON(500, gin.H{"error": "Pratinjau belum bisa dimuat."})
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, gin.H{"sender": sender, "text": previews[sender].text})
}

// InboxContacts = daftar kontak (diurutkan dari yang terbaru) + penanda butuh manusia.
// Urutan memakai GREATEST(max created_at, last_msg_at) agar selaras WhatsApp Web:
// last_msg_at diisi dari LastMsgTimestamp WA / timestamp pesan (bukan read-receipt).
func InboxContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	db := database.DB.WithContext(c.Request.Context())

	type contactRow struct {
		Sender   string    `json:"sender"`
		LastAt   time.Time `json:"last_at"`
		LastMsg  string    `json:"last_msg"`
		Pinned   bool
		PinnedAt *time.Time
	}
	var rows []contactRow
	// Ambil thread dari state chat yang sudah dibackfill dan selalu dimajukan saat
	// pesan masuk/keluar. State tetap menampilkan chat meski preview lokal tertunda.
	type activityRow struct {
		Sender   string
		LastAt   time.Time
		ChatName string
	}
	var activities []activityRow
	// InboxReadState sudah dibackfill saat startup dan dimajukan atomik setiap
	// pesan. Menggunakannya menghindari GROUP BY seluruh chat_histories setiap
	// kali UI melakukan refresh daftar Inbox.
	// Read state dari HistorySync bisa berisi chat yang tidak punya satu pun
	// pesan tersimpan lokal (nomor hantu/arsip HP). Thread seperti itu hanya
	// menampilkan "+nomor" tanpa nama & preview, jadi disembunyikan kecuali
	// punya chat lokal atau kontak bernama. Metadata grup/layanan WA adalah bukti
	// thread valid meskipun seluruh isinya baru berupa notifikasi sistem.
	if err := db.Model(&models.InboxReadState{}).
		Select("sender, last_msg_at AS last_at, chat_name").
		Where("agent_id = ? AND sender <> '' AND last_msg_at IS NOT NULL", id).
		// Chat terarsip hanya tampil bila keberadaannya terkonfirmasi (pernah
		// masuk payload riwayat HP / event live) atau punya isi percakapan
		// lokal yang substansial. Bendera arsip yatim milik chat yang sudah
		// dihapus dari HP disembunyikan, meniru tampilan arsip WhatsApp.
		Where(`(
			archived = ?
			OR last_history_seen_at IS NOT NULL
			OR (SELECT COUNT(*) FROM chat_histories cx
				WHERE cx.agent_id = inbox_read_states.agent_id AND cx.sender = inbox_read_states.sender) >= 5
		)`, false).
		Where(`(
			(sender LIKE '%@g.us' AND TRIM(COALESCE(chat_name, '')) <> '')
			OR sender = '0'
			OR
			EXISTS (SELECT 1 FROM chat_histories ch
				WHERE ch.agent_id = inbox_read_states.agent_id AND ch.sender = inbox_read_states.sender)
			OR EXISTS (SELECT 1 FROM contacts c
				WHERE c.agent_id = inbox_read_states.agent_id AND c.number = inbox_read_states.sender
					AND TRIM(COALESCE(c.name, '')) <> '')
		)`).
		Order("last_msg_at DESC, sender ASC").
		Scan(&activities).Error; err != nil {
		c.JSON(500, gin.H{"error": "Daftar percakapan belum bisa dimuat"})
		return
	}

	chatNames := make(map[string]string, len(activities))
	rows = make([]contactRow, 0, len(activities))
	for _, a := range activities {
		chatNames[a.Sender] = a.ChatName
		rows = append(rows, contactRow{Sender: a.Sender, LastAt: a.LastAt})
	}
	knownThreads := make(map[string]bool, len(rows))
	for _, row := range rows {
		knownThreads[row.Sender] = true
	}
	for _, group := range services.WA(id).CachedGroups() {
		if !knownThreads[group.JID] {
			rows = append(rows, contactRow{Sender: group.JID, LastMsg: "Grup WhatsApp"})
			knownThreads[group.JID] = true
		}
	}
	var pinnedStates []models.InboxReadState
	if err := db.Select("sender", "pin_changed_at", "last_msg_at").Where("agent_id = ? AND pinned = ?", id, true).Find(&pinnedStates).Error; err != nil {
		c.JSON(500, gin.H{"error": "Status chat tersemat belum bisa dimuat"})
		return
	}
	pinnedBySender := make(map[string]*time.Time, len(pinnedStates))
	for _, state := range pinnedStates {
		pinnedBySender[state.Sender] = state.PinChangedAt
		if !knownThreads[state.Sender] {
			row := contactRow{Sender: state.Sender}
			if state.LastMsgAt != nil {
				row.LastAt = *state.LastMsgAt
			}
			rows = append(rows, row)
			knownThreads[state.Sender] = true
		}
	}
	// Chat terarsip sering tidak punya pesan lokal (chat lama dari HP), jadi
	// mudah tersembunyi oleh filter thread hantu di atas. Tampilkan kembali
	// dari state arsipnya, sejajar dengan penyelamatan chat tersemat — hanya
	// bila keberadaannya terkonfirmasi riwayat HP / isi lokal substansial,
	// agar bendera arsip yatim (chat sudah dihapus dari HP) tetap tersembunyi.
	var archivedStates []models.InboxReadState
	if err := db.Select("sender", "archive_changed_at", "last_msg_at", "last_history_seen_at", "whats_app_synced", "whats_app_unread_count").Where("agent_id = ? AND archived = ?", id, true).Find(&archivedStates).Error; err != nil {
		c.JSON(500, gin.H{"error": "Status chat terarsip belum bisa dimuat"})
		return
	}
	unconfirmedSenders := make([]string, 0, len(archivedStates))
	for _, state := range archivedStates {
		if state.LastHistorySeenAt == nil && !knownThreads[state.Sender] {
			unconfirmedSenders = append(unconfirmedSenders, state.Sender)
		}
	}
	substantialThread := make(map[string]bool, len(unconfirmedSenders))
	if len(unconfirmedSenders) > 0 {
		type senderCount struct {
			Sender string
			Total  int
		}
		var counts []senderCount
		if err := db.Model(&models.ChatHistory{}).
			Select("sender, COUNT(*) AS total").
			Where("agent_id = ? AND sender IN ?", id, unconfirmedSenders).
			Group("sender").Scan(&counts).Error; err != nil {
			c.JSON(500, gin.H{"error": "Isi percakapan terarsip belum bisa dimuat"})
			return
		}
		for _, count := range counts {
			if count.Total >= 5 {
				substantialThread[count.Sender] = true
			}
		}
	}
	for _, state := range archivedStates {
		if state.LastHistorySeenAt == nil && !substantialThread[state.Sender] {
			continue
		}
		if !knownThreads[state.Sender] {
			row := contactRow{Sender: state.Sender}
			if state.LastMsgAt != nil {
				row.LastAt = *state.LastMsgAt
			} else if state.ArchiveChangedAt != nil {
				row.LastAt = *state.ArchiveChangedAt
			}
			rows = append(rows, row)
			knownThreads[state.Sender] = true
		}
	}
	for i := range rows {
		rows[i].PinnedAt, rows[i].Pinned = pinnedBySender[rows[i].Sender]
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if rows[i].Pinned != rows[j].Pinned {
			return rows[i].Pinned
		}
		if rows[i].LastAt.Equal(rows[j].LastAt) {
			return rows[i].Sender < rows[j].Sender
		}
		return rows[i].LastAt.After(rows[j].LastAt)
	})

	// Keep ordering stable across refreshes. Only hydrate the visible window.
	total := len(rows)
	archivedCount, archivedUnread := 0, 0
	limit, _ := strconv.Atoi(c.Query("limit"))
	if limit > 0 && total > limit {
		archive := make(map[string]bool, len(archivedStates))
		for _, state := range archivedStates {
			if knownThreads[state.Sender] {
				archive[state.Sender] = true
				archivedCount++
				if state.WhatsAppSynced && state.WhatsAppUnreadCount > 0 {
					archivedUnread++
				}
			}
		}
		sort.SliceStable(rows, func(i, j int) bool { return !archive[rows[i].Sender] && archive[rows[j].Sender] })
		rows = rows[:limit]
	}
	senders := make([]string, 0, len(rows))
	for _, r := range rows {
		senders = append(senders, r.Sender)
	}
	var window []string
	if total > len(rows) {
		window = senders
	}
	previews, err := inboxPreviewsFor(db, id, "", window)
	if err != nil {
		c.JSON(500, gin.H{"error": "Pratinjau percakapan belum bisa dimuat"})
		return
	}
	staleMap := make(map[string]bool, len(rows))
	for i, r := range rows {
		preview := previews[r.Sender]
		if _, ok := chatNames[r.Sender]; ok {
			staleMap[r.Sender] = preview.at.IsZero() || r.LastAt.After(preview.at)
			rows[i].LastMsg = preview.text
		}
	}

	needsHuman := map[string]bool{}
	if len(senders) > 0 {
		var hs []models.Handoff
		db.Select("sender").Where("agent_id = ? AND sender IN ?", id, senders).Find(&hs)
		for _, h := range hs {
			needsHuman[h.Sender] = true
		}
	}

	names, err := services.WA(id).CachedContactNames(c.Request.Context())
	if err != nil || names == nil {
		names = map[string]string{}
	}
	groupNames := map[string]string{}
	pauses := map[string]*time.Time{}
	inboxAliases := map[string]models.Contact{}
	if len(senders) > 0 {
		var cs []models.Contact
		db.Select(
			"id", "number", "name", "manual_pause_until",
		).
			Where("agent_id = ? AND number IN ?", id, senders).Find(&cs)
		now := time.Now()
		for i := range cs {
			inboxAliases[cs[i].Number] = cs[i]
			if cs[i].ManualPauseUntil != nil && cs[i].ManualPauseUntil.After(now) {
				pauses[cs[i].Number] = cs[i].ManualPauseUntil
			}
		}
		var groupConfigs []models.GroupGuardConfig
		db.Select("group_jid", "group_name").
			Where("agent_id = ? AND group_jid IN ?", id, senders).Find(&groupConfigs)
		for _, group := range groupConfigs {
			if strings.TrimSpace(group.GroupName) != "" {
				groupNames[group.GroupJID] = group.GroupName
			}
		}
	}

	inboxNames := map[string]string{}
	whatsappUnread := map[string]int{}
	whatsappSynced := map[string]bool{}
	readSyncPending := map[string]bool{}
	archivedBySender := map[string]bool{}
	contactLabels := map[string][]gin.H{}
	if len(senders) > 0 {
		var states []models.InboxReadState
		if err := db.Where("agent_id = ? AND sender IN ?", id, senders).Find(&states).Error; err != nil {
			c.JSON(500, gin.H{"error": "Status baca dan arsip percakapan belum dapat dimuat."})
			return
		}
		for _, state := range states {
			if ct := inboxAliases[state.Sender]; ct.ID != 0 && state.InboxContactID == ct.ID {
				inboxNames[state.Sender] = ct.Name
			}
			whatsappUnread[state.Sender] = state.WhatsAppUnreadCount
			whatsappSynced[state.Sender] = state.WhatsAppSynced
			readSyncPending[state.Sender] = !state.WhatsAppSynced && state.LastReadAt != nil && (state.LastMsgAt == nil || !state.LastReadAt.Before(*state.LastMsgAt))
			archivedBySender[state.Sender] = state.Archived
		}
		type inboxLabelRow struct {
			Sender  string
			LabelID string
			Name    string
			Color   int
		}
		var labelRows []inboxLabelRow
		db.Table("chat_labels AS cl").
			Select("cl.sender, cl.label_id, l.name, l.color").
			Joins("JOIN labels AS l ON l.agent_id = cl.agent_id AND l.label_id = cl.label_id").
			Where("cl.agent_id = ? AND cl.sender IN ?", id, senders).
			Order("l.name ASC").Scan(&labelRows)
		for _, label := range labelRows {
			contactLabels[label.Sender] = append(contactLabels[label.Sender], gin.H{
				"label_id": label.LabelID, "name": label.Name, "color": label.Color,
			})
		}
	}

	out := make([]gin.H, 0, len(rows))
	for _, r := range rows {
		isGroup := services.IsGroupJID(r.Sender)
		isService := services.IsWhatsAppServiceSender(r.Sender)
		if (isGroup || isService) && chatNames[r.Sender] != "" {
			names[r.Sender] = chatNames[r.Sender]
		}
		if isService && names[r.Sender] == "" {
			names[r.Sender] = services.WhatsAppServiceName(r.Sender)
		}
		if isGroup {
			if live := strings.TrimSpace(services.WA(id).GroupName(r.Sender)); live != "" {
				names[r.Sender] = live
			} else if names[r.Sender] == "" || names[r.Sender] == r.Sender || names[r.Sender] == "Grup WhatsApp" {
				names[r.Sender] = groupNames[r.Sender]
				if names[r.Sender] == "" {
					names[r.Sender] = "Grup WhatsApp"
				}
			}
		}
		msg := strings.TrimSpace(r.LastMsg)
		// Normalisasi whitespace preview agar list tidak "melebar".
		msg = strings.Join(strings.Fields(msg), " ")
		short := truncateChatPreview(msg, 64)
		out = append(out, gin.H{
			"sender": r.Sender, "last_at": r.LastAt, "last_msg": short, "preview_truncated": short != msg,
			"last_reaction": previews[r.Sender].reaction, "last_from_me": previews[r.Sender].outgoing, "last_delivery_status": previews[r.Sender].delivery,
			"pinned": r.Pinned, "pinned_at": r.PinnedAt,
			"archived":      archivedBySender[r.Sender],
			"preview_stale": staleMap[r.Sender],
			"is_group":      isGroup,
			"read_only":     isService,
			"labels":        contactLabels[r.Sender],
			"needs_human":   needsHuman[r.Sender], "manual_pause_until": pauses[r.Sender],
			"name": names[r.Sender], "inbox_name": inboxNames[r.Sender], "unread_known": whatsappSynced[r.Sender], "read_sync_pending": readSyncPending[r.Sender],
			"unread_count": func() int {
				if whatsappSynced[r.Sender] {
					return whatsappUnread[r.Sender]
				}
				return 0
			}(),
		})
	}
	// Foto daftar chat harus dapat dimuat sebelum operator membuka percakapan.
	c.JSON(200, gin.H{"data": out, "media_token": issueMediaToken(currentTenantID(c), id), "has_more": total > len(rows), "total": total, "archive_count": archivedCount, "archive_unread": archivedUnread})
}

// SetInboxChatArchived mengarsipkan/mengeluarkan chat lewat app-state
// WhatsApp (sama seperti WhatsApp Web), lalu memperbarui state lokal.
func SetInboxChatArchived(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender   string `json:"sender"`
		Archived bool   `json:"archived"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Sender) == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}
	sender := services.NormalizeInboxSender(strings.TrimSpace(req.Sender))
	var target types.JID
	if strings.Contains(sender, "@") {
		parsed, err := types.ParseJID(sender)
		if err != nil {
			c.JSON(400, gin.H{"error": "JID chat tidak valid"})
			return
		}
		target = parsed
	} else {
		resolved, err := services.WA(id).ResolveLabelChatJID(c.Request.Context(), sender)
		if err != nil {
			c.JSON(502, gin.H{"error": err.Error()})
			return
		}
		target = resolved
	}
	var state models.InboxReadState
	database.DB.Where("agent_id = ? AND sender = ?", id, sender).First(&state)
	var lastAt time.Time
	if state.LastMsgAt != nil {
		lastAt = *state.LastMsgAt
	}
	if err := services.WA(id).SetChatArchived(c.Request.Context(), target, req.Archived, lastAt); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak perubahan arsip: " + err.Error()})
		return
	}
	if err := OnWAChatArchive(id, services.ChatArchiveUpdate{Sender: sender, Archived: req.Archived, ChangedAt: time.Now()}); err != nil {
		c.JSON(500, gin.H{"error": "Status arsip lokal belum bisa disimpan"})
		return
	}
	c.JSON(200, gin.H{"data": gin.H{"sender": sender, "archived": req.Archived}})
}

// MarkInboxConversationRead memajukan posisi baca lokal secara instan agar UI
// Inbox tidak lemot saat operator pilih chat. Sinkronisasi receipt ke WhatsApp
// dijalankan di background (best-effort) supaya API WA tidak memblokir klik.
func MarkInboxConversationRead(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender        string `json:"sender"`
		LastMessageID uint   `json:"last_message_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Sender) == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}
	sender := services.NormalizeInboxSender(req.Sender)
	var latest models.ChatHistory
	if err := database.DB.Where("agent_id = ? AND sender = ?", id, sender).
		Order("created_at DESC, id DESC").First(&latest).Error; err != nil {
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(500, gin.H{"error": "Riwayat chat belum bisa dibaca"})
			return
		}
		if services.IsGroupJID(sender) {
			c.JSON(200, gin.H{"ok": true, "sender": sender, "whatsapp_synced": false, "pending_wa_sync": false})
			return
		}
		c.JSON(404, gin.H{"error": "Percakapan tidak ditemukan"})
		return
	}
	if req.LastMessageID != 0 && req.LastMessageID != latest.ID {
		c.JSON(200, gin.H{"ok": true, "sender": sender, "newer_messages": true, "whatsapp_synced": false, "pending_wa_sync": false})
		return
	}
	state := models.InboxReadState{AgentID: id, Sender: sender}
	if err := ensureInboxReadState(id, sender); err != nil {
		c.JSON(500, gin.H{"error": "Gagal membaca status percakapan"})
		return
	}
	if err := database.DB.Where("agent_id = ? AND sender = ?", id, sender).First(&state).Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal membaca status percakapan"})
		return
	}

	// Sudah terbaca sampai pesan terbaru → tidak perlu hit WA lagi.
	alreadyRead := state.LastReadAt != nil &&
		!state.LastReadAt.Before(latest.CreatedAt) &&
		state.WhatsAppUnreadCount == 0 &&
		state.WhatsAppSynced
	if alreadyRead {
		c.JSON(200, gin.H{"ok": true, "sender": sender, "whatsapp_synced": true, "already_read": true})
		return
	}

	// Ambil hanya ID pesan masuk yang belum dibaca (cap 40 agar ringan).
	var messageIDs []string
	unreadQuery := database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND TRIM(COALESCE(message, '')) <> '' AND wa_msg_id <> ''", id, sender).
		Where("(created_at < ? OR (created_at = ? AND id <= ?))", latest.CreatedAt, latest.CreatedAt, latest.ID)
	if state.LastReadAt != nil && state.WhatsAppSynced {
		unreadQuery = unreadQuery.Where("created_at > ?", *state.LastReadAt)
	}
	if err := unreadQuery.Order("created_at DESC, id DESC").Limit(40).Pluck("wa_msg_id", &messageIDs).Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal membaca status pesan"})
		return
	}
	// Balik ke urutan kronologis untuk receipt.
	for left, right := 0, len(messageIDs)-1; left < right; left, right = left+1, right-1 {
		messageIDs[left], messageIDs[right] = messageIDs[right], messageIDs[left]
	}

	// Update lokal dulu supaya badge unread hilang tanpa menunggu WA.
	local := database.DB.Model(&models.InboxReadState{}).
		Where("id = ? AND (last_read_at IS NULL OR last_read_at <= ?)", state.ID, latest.CreatedAt).
		Where("last_msg_at IS NULL OR last_msg_at <= ?", latest.CreatedAt).
		Where(map[string]any{"whats_app_state_at": state.WhatsAppStateAt}).
		Updates(map[string]any{"last_read_at": latest.CreatedAt, "whats_app_unread_count": 0, "whats_app_synced": false})
	if local.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal menyimpan posisi baca Inbox"})
		return
	}
	pending := local.RowsAffected > 0 && services.WA(id).IsConnected()
	if local.RowsAffected > 0 {
		publishInboxEvent(id, sender, "read")
	}
	logCSActivity(c, id, sender, "read", "Membuka percakapan")
	if pending {
		services.Go("syncInboxRead", func() {
			if err := services.WA(id).MarkConversationRead(sender, messageIDs, latest.CreatedAt); err != nil {
				log.Printf("WA agent %d: status baca Inbox belum dikonfirmasi: %v", id, err)
				return
			}
			// A receipt for this snapshot cannot clear a later incoming message.
			result := database.DB.Model(&models.InboxReadState{}).
				Where("id = ? AND last_read_at = ? AND whats_app_synced = ?", state.ID, latest.CreatedAt, false).
				Where("last_msg_at IS NULL OR last_msg_at <= ?", latest.CreatedAt).
				Where(map[string]any{"whats_app_state_at": state.WhatsAppStateAt}).
				Updates(map[string]any{"whats_app_synced": true, "whats_app_state_at": gorm.Expr("CASE WHEN whats_app_state_at > ? THEN whats_app_state_at ELSE ? END", latest.CreatedAt, latest.CreatedAt)})
			if result.Error == nil && result.RowsAffected > 0 {
				publishInboxEvent(id, sender, "read")
			}
		})
	}
	c.JSON(200, gin.H{"ok": true, "sender": sender, "newer_messages": local.RowsAffected == 0, "whatsapp_synced": false, "pending_wa_sync": pending})
}

// DeleteInboxConversation menghapus riwayat chat satu kontak dari inbox agent.
// Menghapus: chat_histories, handoff, conversation_memory, ai_turns untuk sender itu.
// Tidak menghapus data CRM (contacts) — hanya menghilangkan thread di Inbox.
func DeleteInboxConversation(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := strings.TrimSpace(c.Query("sender"))
	if sender == "" {
		sender = strings.TrimSpace(c.Param("sender"))
	}
	if sender == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}

	// Ambil path media dulu (opsional hapus file di disk).
	var mediaPaths []string
	database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND media_path != '' AND media_path IS NOT NULL", id, sender).
		Pluck("media_path", &mediaPaths)

	tx := database.DB.Begin()
	if tx.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal memulai penghapusan chat"})
		return
	}
	if err := tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.AdReferral{}).Error; err != nil {
		tx.Rollback()
		c.JSON(500, gin.H{"error": "Gagal menghapus data iklan percakapan"})
		return
	}
	// Do not leave a future delivery behind after the operator deletes a chat.
	if tx.Migrator().HasTable(&models.InboxJob{}) {
		var active int64
		if err := tx.Model(&models.InboxJob{}).Where("agent_id=? AND sender=? AND status='sending'", id, sender).Count(&active).Error; err != nil || active > 0 {
			tx.Rollback()
			c.JSON(409, gin.H{"error": "Periksa pengiriman terjadwal sebelum menghapus percakapan."})
			return
		}
		if err := tx.Where("agent_id=? AND sender=? AND status<>'sending'", id, sender).Delete(&models.InboxJob{}).Error; err != nil {
			tx.Rollback()
			c.JSON(500, gin.H{"error": "Jadwal percakapan belum bisa dihapus."})
			return
		}
	}
	res := tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.ChatHistory{})
	if res.Error != nil {
		tx.Rollback()
		c.JSON(500, gin.H{"error": "Gagal menghapus riwayat chat"})
		return
	}
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.Handoff{}).Error
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.ConversationMemory{}).Error
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.ConversationWork{}).Error
	for _, model := range []any{&models.FollowUpReminderReceipt{}, &models.FollowUpNotificationDelivery{}} {
		if err := tx.Where("task_id IN (?)", tx.Model(&models.FollowUpTask{}).Select("id").Where("agent_id = ? AND number = ?", id, sender)).Delete(model).Error; err != nil {
			tx.Rollback()
			c.JSON(500, gin.H{"error": "Pengingat percakapan belum dapat dihapus"})
			return
		}
	}
	_ = tx.Where("agent_id = ? AND number = ?", id, sender).Delete(&models.FollowUpTask{}).Error
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.PinnedMessage{}).Error
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.AITurn{}).Error
	_ = tx.Where("agent_id = ? AND sender = ?", id, sender).Delete(&models.InboxReadState{}).Error
	if err := tx.Commit().Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal menyelesaikan penghapusan chat"})
		return
	}

	// Best-effort hapus file media di disk (abaikan error).
	seen := map[string]bool{}
	for _, p := range mediaPaths {
		p = strings.TrimSpace(p)
		if p == "" || seen[p] {
			continue
		}
		seen[p] = true
		_ = os.Remove(p)
	}
	publishInboxEvent(id, sender, "delete")

	c.JSON(200, gin.H{
		"message":       "Chat dihapus dari inbox",
		"sender":        sender,
		"deleted_chats": res.RowsAffected,
		"deleted_media": len(seen),
	})
}

const (
	defaultInboxConversationLimit = 100
	maxInboxConversationLimit     = 200
)

func inboxConversationLimit(raw string) int {
	limit, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || limit <= 0 {
		return defaultInboxConversationLimit
	}
	if limit > maxInboxConversationLimit {
		return maxInboxConversationLimit
	}
	return limit
}

func parseInboxConversationCursor(rawAt, rawID string) (time.Time, uint, error) {
	rawAt = strings.TrimSpace(rawAt)
	rawID = strings.TrimSpace(rawID)
	if rawAt == "" && rawID == "" {
		return time.Time{}, 0, nil
	}
	if rawAt == "" || rawID == "" {
		return time.Time{}, 0, fmt.Errorf("cursor percakapan tidak lengkap")
	}
	beforeAt, err := time.Parse(time.RFC3339Nano, rawAt)
	if err != nil {
		return time.Time{}, 0, fmt.Errorf("waktu cursor percakapan tidak valid")
	}
	beforeID, err := strconv.ParseUint(rawID, 10, 64)
	if err != nil || beforeID == 0 {
		return time.Time{}, 0, fmt.Errorf("ID cursor percakapan tidak valid")
	}
	return beforeAt, uint(beforeID), nil
}

// Only read small media envelopes for the current page. The protobuf may
// contain media keys and quotes. Never attach it to the response.
func enrichInboxMedia(db *gorm.DB, agentID uint, sender string, messages []models.ChatHistory) {
	index := make(map[uint]*models.ChatHistory)
	ids := make([]uint, 0)
	for i := range messages {
		m := &messages[i]
		if m.Revoked {
			continue
		}
		if m.MediaType == "audio" || m.MediaType == "document" {
			index[m.ID] = m
			ids = append(ids, m.ID)
		}
	}
	if len(ids) == 0 {
		return
	}
	query := db.Model(&models.ChatHistory{}).Select("id", "sender", "media_metadata").
		Where("agent_id = ? AND id IN ? AND COALESCE(revoked,false) = false", agentID, ids).
		Where("((media_type = 'audio' AND LENGTH(media_metadata) BETWEEN 1 AND ?) OR (media_type = 'document' AND LENGTH(media_metadata) BETWEEN 1 AND ?))", 32<<10, 128<<10)
	if sender != "" {
		query = query.Where("sender=?", sender)
	}
	rows, err := query.Rows()
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var id uint
		var raw []byte
		var peer string
		if rows.Scan(&id, &peer, &raw) != nil || index[id] == nil || index[id].Sender != peer {
			continue
		}
		var envelope waE2E.Message
		options := proto.UnmarshalOptions{DiscardUnknown: true, RecursionLimit: 16}
		if options.Unmarshal(raw, &envelope) != nil {
			continue
		}
		if m := index[id]; m.MediaType == "document" {
			size, forwarded := services.InboxDocumentInfo(&envelope)
			if m.MediaSize == 0 {
				m.MediaSize = size
			}
			m.Forwarded = m.Forwarded || forwarded
			continue
		}
		audio := envelope.GetAudioMessage()
		if audio == nil || audio.GetViewOnce() {
			continue
		}
		m := index[id]
		m.VoiceNote = m.VoiceNote || audio.GetPTT()
		m.AudioSeconds = audio.GetSeconds()
		if waveform := audio.GetWaveform(); len(waveform) > 0 && len(waveform) <= 256 {
			m.AudioWaveform = waveform
		}
	}
}

// InboxConversation memuat jendela pesan terbaru. Riwayat lama tetap tersedia
// melalui cursor before_at + before_id agar setiap halaman lama hanya diunduh
// sekali dan pesan terbaru tetap dapat disegarkan secara terpisah.
func InboxConversation(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	sender := c.Query("sender")
	if sender == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}
	sender = strings.TrimPrefix(strings.TrimSpace(sender), "+")
	limit := inboxConversationLimit(c.Query("limit"))
	beforeAt, beforeID, cursorErr := parseInboxConversationCursor(
		c.Query("before_at"),
		c.Query("before_id"),
	)
	if cursorErr != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": cursorErr.Error()})
		return
	}
	around := c.Query("around_id")
	if around != "" {
		target, err := strconv.ParseUint(around, 10, 64)
		if err != nil || target == 0 || beforeID != 0 {
			c.JSON(400, gin.H{"error": "Posisi pesan tidak valid."})
			return
		}
		beforeAt, beforeID, err = inboxSearchBoundary(db, id, sender, uint(target), limit)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(404, gin.H{"error": "Pesan sudah tidak tersedia."})
			return
		}
		if err != nil {
			c.JSON(500, gin.H{"error": "Posisi pesan belum bisa dimuat."})
			return
		}
	}
	// Jangan load blob media_metadata ke memori. Metadata historis dapat berukuran
	// besar dan sebelumnya tetap terbaca karena SELECT chat_histories.*.
	var msgs []models.ChatHistory
	query := db.Model(&models.ChatHistory{}).
		Omit("MediaMetadata", "MediaText").
		Where("agent_id = ? AND sender = ? AND COALESCE(media_type,'') <> ?", id, sender, hiddenForMe)
	if beforeID > 0 {
		query = query.Where(
			"(created_at < ?) OR (created_at = ? AND id < ?)",
			beforeAt, beforeAt, beforeID,
		)
	}
	result := query.
		Order("created_at DESC, id DESC").
		Limit(limit + 1).
		Find(&msgs)
	if result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat percakapan"})
		return
	}
	hasMore := len(msgs) > limit
	if hasMore {
		msgs = msgs[:limit]
	}
	var nextBeforeAt *time.Time
	var nextBeforeID uint
	if hasMore && len(msgs) > 0 {
		oldest := msgs[len(msgs)-1]
		cursorAt := oldest.CreatedAt
		nextBeforeAt = &cursorAt
		nextBeforeID = oldest.ID
	}

	// Ambil hanya ID yang punya metadata, tanpa pernah memindahkan isi blob.
	messageIDs := make([]uint, 0, len(msgs))
	for i := range msgs {
		messageIDs = append(messageIDs, msgs[i].ID)
	}
	metadataAvailable := make(map[uint]struct{}, len(messageIDs))
	if len(messageIDs) > 0 {
		var metadataIDs []uint
		db.Model(&models.ChatHistory{}).
			Where("id IN ? AND media_metadata IS NOT NULL AND LENGTH(media_metadata) > 0", messageIDs).
			Pluck("id", &metadataIDs)
		for _, messageID := range metadataIDs {
			metadataAvailable[messageID] = struct{}{}
		}
	}

	for i := range msgs {
		msgs[i].MediaMetadata = nil
		_, hasMediaMetadata := metadataAvailable[msgs[i].ID]
		describeInboxFile(&msgs[i], hasMediaMetadata)
	}
	enrichInboxMedia(db, id, sender, msgs)
	enrichInboxPolls(c.Request.Context(), db, id, sender, msgs)
	for left, right := 0, len(msgs)-1; left < right; left, right = left+1, right-1 {
		msgs[left], msgs[right] = msgs[right], msgs[left]
	}
	// Lengkapi reply_text dari pesan yang di-quote (wa_msg_id) supaya UI quote + scroll
	// tetap jalan untuk data lama yang tidak menyimpan preview.
	enrichConversationReplyPreviews(msgs)
	// Tempelkan reaksi emoji per pesan (chip di bubble, seperti WhatsApp).
	if len(msgs) > 0 {
		waIDs := make([]string, 0, len(msgs))
		for _, msg := range msgs {
			if strings.TrimSpace(msg.WAMsgID) != "" {
				waIDs = append(waIDs, msg.WAMsgID)
			}
		}
		if len(waIDs) > 0 {
			var reacts []models.MessageReaction
			db.Where("agent_id = ? AND sender = ? AND wa_msg_id IN ? AND emoji <> ''", id, sender, waIDs).
				Order("created_at ASC, id ASC").Find(&reacts)
			byMsg := make(map[string][]models.ReactionView, len(reacts))
			for _, react := range reacts {
				byMsg[react.WAMsgID] = append(byMsg[react.WAMsgID], models.ReactionView{
					Emoji: react.Emoji, ReactorName: react.ReactorName, Mine: react.Reactor == "me",
				})
			}
			for i := range msgs {
				if views, ok := byMsg[msgs[i].WAMsgID]; ok {
					msgs[i].Reactions = views
				}
			}
		}
	}
	if services.IsGroupJID(sender) {
		participants := make([]string, 0)
		for _, msg := range msgs {
			if msg.ParticipantJID != "" && !msg.FromHuman {
				participants = append(participants, msg.ParticipantJID)
			}
		}
		names := services.WA(id).CachedParticipantNames(c.Request.Context(), participants)
		display := services.WA(id).GroupDisplay()
		phones := make(map[string]string, len(names))
		for jid := range names {
			phones[jid] = display.ParticipantPhone(c.Request.Context(), jid)
		}
		for i := range msgs {
			if msgs[i].FromHuman {
				msgs[i].ParticipantName = "Anda"
			} else {
				if storedName := strings.TrimSpace(msgs[i].ParticipantName); storedName != "" && msgs[i].MediaType != "system" {
					msgs[i].Message = strings.TrimPrefix(msgs[i].Message, storedName+": ")
				}
				msgs[i].ParticipantName = names[msgs[i].ParticipantJID]
				msgs[i].ParticipantPhone = phones[msgs[i].ParticipantJID]
			}
			if msgs[i].MediaType != "system" && !msgs[i].Revoked {
				msgs[i].MentionNames = display.Mentions(c.Request.Context(), msgs[i].Message+" "+msgs[i].Reply)
			}
		}
	}
	var handoff models.Handoff
	handoffFound := db.Where("agent_id = ? AND sender = ?", id, sender).First(&handoff).Error == nil
	var contact models.Contact
	db.Select("manual_pause_until").Where("agent_id = ? AND number = ?", id, sender).First(&contact)
	var pauseUntil *time.Time
	if contact.ManualPauseUntil != nil && contact.ManualPauseUntil.After(time.Now()) {
		pauseUntil = contact.ManualPauseUntil
	}
	var agent models.Agent
	if err := db.Select("id", "handoff_notify_enabled", "handoff_notify_number").First(&agent, id).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Status balasan otomatis belum dapat dimuat"})
		return
	}
	var ad *adReferralView
	if !services.IsGroupJID(sender) && !services.IsWhatsAppServiceSender(sender) {
		if beforeID == 0 {
			var err error
			ad, err = conversationAd(db, id, sender)
			logIfErr(err, "gagal membaca sumber iklan percakapan")
		}
		if ad != nil || beforeID > 0 {
			logIfErr(attachMessageAds(db, id, sender, msgs), "gagal membaca iklan pada pesan")
		}
	}
	c.JSON(200, gin.H{
		"data": msgs, "sender": sender, "has_more": hasMore, "loaded_count": len(msgs),
		"has_newer":      around != "" && beforeID > 0,
		"ad_referral":    ad,
		"next_before_at": nextBeforeAt, "next_before_id": nextBeforeID,
		"needs_human": handoffFound, "manual_pause_until": pauseUntil, "handoff": handoff,
		"internal_notification_recipient": isInternalNotificationRecipient(agent, sender),
		"media_token":                     issueMediaToken(currentTenantID(c), id),
	})
}

// enrichConversationReplyPreviews mengisi ReplyText kosong dari pesan target di batch
// yang sama (ID persis). Tidak menebak pesan terdekat atau menulis ke database.
func enrichConversationReplyPreviews(msgs []models.ChatHistory) {
	if len(msgs) == 0 {
		return
	}
	byWA := make(map[string]*models.ChatHistory, len(msgs))
	for i := range msgs {
		wa := strings.TrimSpace(msgs[i].WAMsgID)
		if wa == "" {
			continue
		}
		byWA[wa] = &msgs[i]
	}
	previewOf := func(m *models.ChatHistory) string {
		if m == nil {
			return ""
		}
		if t := strings.TrimSpace(m.Message); t != "" {
			return truncateChatPreview(t, 160)
		}
		if t := strings.TrimSpace(m.Reply); t != "" {
			return truncateChatPreview(t, 160)
		}
		switch m.MediaType {
		case "image", "sticker":
			return "📷 Foto"
		case "video":
			return "🎥 Video"
		case "audio":
			return "🎵 Audio"
		case "document":
			if m.FileName != "" {
				return "📄 " + m.FileName
			}
			return "📄 Dokumen"
		case "location":
			return "📍 Lokasi"
		}
		return ""
	}
	findTarget := func(replyTo string) *models.ChatHistory {
		replyTo = strings.TrimSpace(replyTo)
		if replyTo == "" {
			return nil
		}
		if hit := byWA[replyTo]; hit != nil {
			return hit
		}
		return nil
	}
	for i := range msgs {
		rt := strings.TrimSpace(msgs[i].ReplyTo)
		if rt == "" {
			continue
		}
		target := findTarget(rt)

		if target == nil {
			continue
		}
		if target.Revoked {
			msgs[i].ReplyText = "Pesan ini dihapus"
		} else if strings.TrimSpace(msgs[i].ReplyText) == "" {
			if prev := previewOf(target); prev != "" {
				msgs[i].ReplyText = prev
			}
		}
		// Pastikan reply_to mengarah ke id yang benar-benar ada di batch (untuk scroll FE).
		if wa := strings.TrimSpace(target.WAMsgID); wa != "" {
			msgs[i].ReplyTo = wa
		} else {
			// Tanpa wa_msg_id: pakai id lokal bertanda "local:" agar FE bisa scroll.
			msgs[i].ReplyTo = fmt.Sprintf("local:%d", target.ID)
		}
	}
}

func truncateChatPreview(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if max <= 0 || len(r) <= max {
		return string(r)
	}
	return string(r[:max]) + "…"
}

// ReanalyzeInboxImage menjalankan ulang vision pada media yang sudah tersimpan.
// Instruksi CS hanya memengaruhi analisis ini dan tidak dikirim sebagai pesan pelanggan.
func ReanalyzeInboxImage(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Instruction string `json:"instruction"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format instruksi tidak valid"})
		return
	}
	req.Instruction = strings.TrimSpace(req.Instruction)
	if len([]rune(req.Instruction)) > 800 {
		c.JSON(400, gin.H{"error": "Instruksi maksimal 800 karakter"})
		return
	}
	var row models.ChatHistory
	if database.DB.Where("id = ? AND agent_id = ?", c.Param("cid"), id).First(&row).Error != nil {
		c.JSON(404, gin.H{"error": "Pesan gambar tidak ditemukan"})
		return
	}
	if row.MediaPath == "" || (row.MediaType != "image" && row.MediaType != "sticker") {
		c.JSON(400, gin.H{"error": "Pesan ini bukan gambar yang dapat dianalisis"})
		return
	}
	data, err := os.ReadFile(row.MediaPath)
	if err != nil {
		c.JSON(404, gin.H{"error": "File gambar sudah tidak tersedia"})
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, id).Error != nil {
		c.JSON(404, gin.H{"error": "Nomor tidak ditemukan"})
		return
	}
	prompt := strings.TrimSpace(agent.SystemPrompt)
	if prompt == "" {
		prompt = "Kamu adalah asisten AI bisnis yang ramah dan akurat."
	}
	tone := agent.Tone
	if tone == "" {
		tone = "ramah"
	}
	var history []models.ChatHistory
	database.DB.Where("agent_id = ? AND sender = ? AND id < ?", id, row.Sender, row.ID).Order("id desc").Limit(12).Find(&history)
	for left, right := 0, len(history)-1; left < right; left, right = left+1, right-1 {
		history[left], history[right] = history[right], history[left]
	}
	result, err := services.AnalyzeCustomerImage(id, prompt, tone, row.Message, req.Instruction, row.Mimetype, data, history)
	if err != nil {
		failureText := "Analisis ulang gagal: " + err.Error()
		database.DB.Model(&row).Updates(map[string]any{
			"image_analysis_status": "failed", "image_analysis": failureText,
			"image_analysis_model": "", "image_analysis_confidence": 0,
			"image_analysis_answer": "", "image_analysis_product_id": 0,
			"image_analysis_needs_human": true,
		})
		publishInboxEvent(id, row.Sender, "analysis")
		name := contactNames(id)[row.Sender]
		dispatchStoredImageAnalysisWebhook(id, row, name, "failed", services.VisionAnalysisResult{Analysis: failureText}, true)
		c.JSON(502, gin.H{"error": "Analisis ulang gagal: " + err.Error()})
		return
	}
	needsHuman := result.NeedsHuman || result.Confidence < 0.55
	database.DB.Model(&row).Updates(map[string]any{
		"image_analysis": result.Analysis, "image_analysis_status": "completed",
		"image_analysis_model": result.Model, "image_analysis_confidence": result.Confidence,
		"image_analysis_answer": result.Answer, "image_analysis_product_id": result.ProductID,
		"image_analysis_needs_human": needsHuman,
	})
	publishInboxEvent(id, row.Sender, "analysis")
	if needsHuman {
		_ = database.DB.Where(models.Handoff{AgentID: id, Sender: row.Sender}).
			Assign(models.Handoff{LastMsg: row.Message}).FirstOrCreate(&models.Handoff{}).Error
	}
	name := contactNames(id)[row.Sender]
	dispatchStoredImageAnalysisWebhook(id, row, name, "completed", result, needsHuman)
	c.JSON(200, gin.H{"data": gin.H{
		"image_analysis": result.Analysis, "image_analysis_status": "completed",
		"image_analysis_model": result.Model, "image_analysis_confidence": result.Confidence,
		"image_analysis_answer": result.Answer, "image_analysis_product_id": result.ProductID,
		"image_analysis_needs_human": needsHuman,
	}})
}

// InboxSend mengirim pesan manual dari dashboard ke kontak (ambil alih dari bot).
func InboxSend(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sendInboxMessage(c, id, services.WA(id))
}

type inboxMessageSender interface {
	IsConnected() bool
	InboxQuoteContext(string, models.ChatHistory) (*waE2E.ContextInfo, error)
	gateway.Device
}

func sendInboxMessage(c *gin.Context, id uint, wa inboxMessageSender) {
	var req struct {
		To                 string                     `json:"to"`
		Message            string                     `json:"message"`
		Mentions           []string                   `json:"mentions"`
		DisableLinkPreview bool                       `json:"disable_link_preview"`
		ReplyTo            string                     `json:"reply_to"`
		ReplyText          string                     `json:"reply_text"`
		Contact            *services.InboxContactCard `json:"contact"`
		Location           *services.InboxLocation    `json:"location"`
		Poll               *services.InboxPoll        `json:"poll"`
		Interactive        *inboxInteractiveRequest   `json:"interactive"`
		Forward            *forwardRequest            `json:"forward"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.To == "" {
		c.JSON(400, gin.H{"error": "Pilih percakapan tujuan dan isi pesan atau kartu kontak"})
		return
	}
	var out services.Outbound
	mediaType := ""
	count := 0
	for _, present := range []bool{req.Interactive != nil, req.Location != nil, req.Poll != nil, req.Contact != nil, req.Forward != nil, strings.TrimSpace(req.Message) != ""} {
		if present {
			count++
		}
	}
	if count != 1 || (req.Interactive != nil || req.Poll != nil || req.Location != nil || req.Forward != nil) && req.ReplyTo != "" {
		c.JSON(400, gin.H{"error": "Kirim satu jenis pesan dalam satu waktu"})
		return
	}
	if req.Poll != nil {
		if err := req.Poll.Validate(); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		mediaType, req.Message = "poll", req.Poll.Text()
	} else if req.Location != nil {
		if err := req.Location.Validate(); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		mediaType, req.Message = "location", req.Location.Text()
	} else if req.Forward != nil {
		mediaType = "forward"
	} else if req.Contact != nil {
		if strings.TrimSpace(req.Message) != "" {
			c.JSON(400, gin.H{"error": "Kirim teks dan kartu kontak sebagai pesan terpisah"})
			return
		}
		if err := req.Contact.Normalize(); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		mediaType, req.Message = "contact", req.Contact.Text()
	} else if req.Interactive == nil && strings.TrimSpace(req.Message) == "" {
		c.JSON(400, gin.H{"error": "Tujuan & pesan wajib diisi"})
		return
	}
	req.To = services.NormalizeInboxSender(req.To)
	if services.IsWhatsAppServiceSender(req.To) {
		c.JSON(400, gin.H{"error": "Chat layanan WhatsApp hanya dapat dibaca"})
		return
	}
	if req.To == "" {
		c.JSON(400, gin.H{"error": "Isi tujuan dengan kode negara atau pilih grup WhatsApp"})
		return
	}
	if services.WA(id).InboxBlocked(req.To) {
		c.JSON(409, gin.H{"error": "Buka blokir nomor ini sebelum mengirim pesan."})
		return
	}
	req.ReplyTo = strings.TrimSpace(req.ReplyTo)
	var quote *waE2E.ContextInfo
	if req.ReplyTo != "" {
		row, valid := inboxActionMessage(c, id, req.To, req.ReplyTo)
		if !valid {
			return
		}
		if row.Revoked || !inboxMessageSent(row) {
			c.JSON(409, gin.H{"error": "Pesan ini tidak dapat dibalas"})
			return
		}
		var quoteErr error
		quote, quoteErr = wa.InboxQuoteContext(req.To, row)
		if quoteErr != nil {
			c.JSON(409, gin.H{"error": quoteErr.Error()})
			return
		}
		req.ReplyText = row.Message
		if services.IsOutgoingHistoryMessage(row) {
			req.ReplyText = row.Reply
		}
		req.ReplyText = truncateChatPreview(req.ReplyText, 160)
	} else {
		req.ReplyText = ""
	}
	// Pause AI dipasang sebelum kirim agar balasan otomatis yang sedang menunggu
	// langsung dibatalkan. Pesan operator sendiri dikirim tanpa artificial delay.
	if !wa.IsConnected() {
		inboxSendError(c, whatsmeow.ErrNotConnected)
		return
	}
	out = services.Outbound{To: req.To, Type: mediaType, Text: req.Message, ReplyTo: req.ReplyTo, Card: req.Contact, Quote: quote, Poll: req.Poll, Location: req.Location}
	if len(req.Mentions) > 0 {
		if mediaType != "" || !services.IsGroupJID(req.To) {
			c.JSON(400, gin.H{"error": "Sebutan hanya untuk pesan teks grup."})
			return
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
		defer cancel()
		members, err := services.WA(id).InboxMentionMembers(ctx, req.To, req.Mentions...)
		if err != nil {
			c.JSON(409, gin.H{"error": err.Error()})
			return
		}
		display, ids, err := services.ResolveInboxMentions(req.Message, req.Mentions, members)
		if err != nil {
			c.JSON(409, gin.H{"error": err.Error()})
			return
		}
		out.Mentions = ids
		req.Message = display
	}
	if req.Interactive != nil {
		var err error
		out, err = buildInboxMenu(id, req.To, *req.Interactive)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		req.Message = out.Text
		out.BeforeSend = func() error {
			_, err := buildInboxMenu(id, req.To, *req.Interactive)
			return err
		}
	} else if mediaType == "" && req.Forward == nil && !req.DisableLinkPreview {
		out.PreviewLink = services.FirstInboxLink(out.Text)
	}
	if req.Forward != nil {
		var err error
		out, err = prepareForward(id, req.To, *req.Forward)
		if err != nil {
			c.JSON(409, gin.H{"error": err.Error()})
			return
		}
		mediaType, req.Message = out.Type, out.Text
		if req.Message == "" {
			req.Message = mediaPlaceholder(mediaType, out.Filename)
		}
	}
	if !claimConversationForReply(c, id, req.To) {
		return
	}
	pauseUntil := pauseAIForManualReply(id, req.To)
	waMsgID, sent := submitInbox(c, id, wa, out)
	if !sent {
		return
	}
	now := time.Now().Truncate(time.Second)
	row := models.ChatHistory{
		AgentID: id, Sender: req.To, Reply: req.Message, FromHuman: true, MediaType: mediaType,
		LinkPreviewDisabled: req.DisableLinkPreview && mediaType == "" && req.Forward == nil,
		WAMsgID:             waMsgID, ReplyTo: req.ReplyTo, ReplyText: req.ReplyText,
		DeliveryStatus: "sent", CreatedAt: now,
	}
	if req.Interactive != nil && len(req.Interactive.Options) > 0 {
		menu := *req.Interactive
		menu.Body = "" // The visible message is already stored in Reply.
		raw, _ := json.Marshal(menu)
		row.InteractiveJSON = string(raw)
	}
	if req.Poll != nil {
		row.PollJSON = req.Poll.JSON()
	}
	if req.Forward != nil {
		row.Forwarded = true
		if len(out.Bytes) > 0 {
			row.MediaPath = storeMedia(id, out.Bytes, out.MIME, out.Filename)
			row.Mimetype, row.FileName, row.VoiceNote = out.MIME, out.Filename, out.Audio.VoiceNote
			if out.Type == "document" {
				row.MediaSize = uint64(len(out.Bytes))
			}
			row.MediaAvailable = row.MediaPath != ""
			row.MediaDownloadable = row.MediaAvailable
		}
	}
	recordConversationResponse(id, req.To, now, true)
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if result.Error != nil {
		// Pesan sudah terkirim ke WhatsApp; jangan membalas 5xx yang dapat membuat
		// operator mengirim ulang. Laporkan kegagalan pencatatan secara eksplisit.
		log.Printf("Pesan WA terkirim tetapi gagal dicatat (agent %d, %s, wa=%s): %v", id, req.To, waMsgID, result.Error)
		logCSActivity(c, id, req.To, "reply", req.Message)
		c.JSON(200, gin.H{"ok": true, "recorded": false, "wa_msg_id": waMsgID, "warning": "Pesan terkirim, tetapi Inbox belum berhasil mencatatnya"})
		return
	}
	// Echo perangkat dapat menang race INSERT setelah WhatsApp mengakui pesan.
	// Ambil row kanoniknya agar frontend tetap menerima ID lokal yang valid.
	if result.RowsAffected == 0 || row.ID == 0 {
		if len(out.Mentions) > 0 {
			// Merge an early device echo only if the exact wire text is unchanged.
			logIfErr(database.DB.Model(&models.ChatHistory{}).Where("agent_id=? AND sender=? AND wa_msg_id=? AND reply=?", id, req.To, waMsgID, out.Text).UpdateColumn("reply", req.Message).Error, "nama sebutan grup")
		}
		if row.InteractiveJSON != "" {
			logIfErr(database.DB.Model(&models.ChatHistory{}).Where("agent_id=? AND sender=? AND wa_msg_id=? AND revoked=?", id, req.To, waMsgID, false).Updates(map[string]any{"interactive_json": row.InteractiveJSON, "reply": req.Message}).Error, "menu interaktif")
		}
		// The echo contains the plain text but not the operator's choice to
		// dismiss the card. Only merge that choice into this exact message.
		if row.LinkPreviewDisabled {
			if err := database.DB.Model(&models.ChatHistory{}).
				Where("agent_id = ? AND sender = ? AND wa_msg_id = ? AND reply = ?", id, req.To, waMsgID, req.Message).
				UpdateColumn("link_preview_disabled", true).Error; err != nil {
				c.JSON(200, gin.H{"ok": true, "recorded": true, "wa_msg_id": waMsgID, "warning": "Pesan terkirim. Pilihan pratinjau belum tersimpan."})
				return
			}
		}
		if queryErr := database.DB.Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", id, req.To, waMsgID).
			First(&row).Error; queryErr != nil {
			log.Printf("Pesan WA terkirim tetapi row kanonik belum ditemukan (agent %d, %s, wa=%s): %v", id, req.To, waMsgID, queryErr)
			logCSActivity(c, id, req.To, "reply", req.Message)
			c.JSON(200, gin.H{"ok": true, "recorded": false, "wa_msg_id": waMsgID, "warning": "Pesan terkirim, tetapi Inbox perlu menyegarkan riwayat"})
			return
		}
	}
	if status := reconcileBufferedReceipt(id, waMsgID); slices.Contains(supersededDeliveryStatuses(status), row.DeliveryStatus) {
		row.DeliveryStatus = status
	}
	touchInboxLastMsg(id, req.To, now)
	logCSActivity(c, id, req.To, "reply", req.Message)

	c.JSON(200, gin.H{
		"ok": true, "recorded": true, "wa_msg_id": waMsgID,
		"message": row, "manual_pause_until": pauseUntil,
	})
}

func inboxSendError(c *gin.Context, err error) {
	status, message := http.StatusBadGateway, "WhatsApp belum mengonfirmasi pengiriman. Periksa percakapan sebelum mencoba lagi."
	switch {
	case errors.Is(err, services.ErrInboxBlocked):
		status, message = 409, "Buka blokir nomor ini sebelum mengirim pesan."
	case errors.Is(err, services.ErrWASendTimeout), errors.Is(err, whatsmeow.ErrMessageTimedOut):
		status, message = http.StatusGatewayTimeout, "Batas waktu konfirmasi WhatsApp habis. Periksa percakapan sebelum mengirim ulang."
	case errors.Is(err, whatsmeow.ErrNoPermissionInGroup):
		status, message = http.StatusForbidden, "WhatsApp menolak pesan karena akun ini tidak memiliki izin kirim di grup."
	case errors.Is(err, whatsmeow.ErrRecipientNotOnWhatsApp):
		status, message = http.StatusUnprocessableEntity, "WhatsApp menyatakan nomor tujuan tidak terdaftar."
	case errors.Is(err, services.ErrWAOffline), errors.Is(err, whatsmeow.ErrNotConnected), errors.Is(err, whatsmeow.ErrNotLoggedIn):
		status, message = http.StatusConflict, "WhatsApp belum tersambung. Tunggu koneksi siap sebelum mengirim."
	}
	c.JSON(status, gin.H{"error": message})
}

// ChatPresence mengirim indikator "mengetik" ke kontak (dipanggil dari Inbox saat CS mengetik).
func ChatPresence(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		To        string `json:"to"`
		Active    bool   `json:"active"`
		Recording bool   `json:"recording"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.To == "" {
		c.JSON(400, gin.H{"error": "to wajib"})
		return
	}
	debugStartedAt := time.Now()
	if to := services.NormalizeInboxSender(req.To); to != "" && !services.IsGroupJID(to) && currentUserID(c) > 0 {
		noteConversationActivity(id, to, currentUserID(c), req.Active, req.Recording)
	}
	err := services.WA(id).ChatActivityContext(c.Request.Context(), req.To, req.Active, req.Recording)
	debugDuration := time.Since(debugStartedAt)
	if err != nil || debugDuration >= 250*time.Millisecond {
		log.Printf("[inbox-debug] typing presence agent=%d active=%t durasi=%s err=%v",
			id, req.Active, debugDuration.Round(time.Millisecond), err)
	}
	c.JSON(200, gin.H{"ok": true})
}

var revokeInboxMessage = func(agentID uint, to, messageID string) error {
	return services.WA(agentID).RevokeMessage(to, types.MessageID(messageID))
}

// RevokeMessage only revokes a sent, outgoing stanza belonging to this agent AND chat.
func RevokeMessage(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	msgID := strings.TrimSpace(c.Param("msgId"))
	var req struct {
		To string `json:"to"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || msgID == "" || req.To == "" {
		c.JSON(400, gin.H{"error": "Tujuan dan ID pesan wajib diisi"})
		return
	}
	req.To = services.NormalizeInboxSender(req.To)
	row, valid := inboxActionMessage(c, id, req.To, msgID)
	if !valid {
		return
	}
	if !services.IsOutgoingHistoryMessage(row) || !inboxMessageSent(row) {
		c.JSON(409, gin.H{"error": "Hanya pesan terkirim dari akun ini yang dapat dihapus untuk semua orang"})
		return
	}
	if row.Revoked {
		c.JSON(200, gin.H{"ok": true, "recorded": true})
		return
	}
	if err := revokeInboxMessage(id, req.To, msgID); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum menerima penghapusan pesan. Periksa koneksi dan coba lagi."})
		return
	}
	if err := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND agent_id = ? AND sender = ?", row.ID, id, req.To).Update("revoked", true).Error; err != nil {
		c.JSON(200, gin.H{"ok": true, "recorded": false, "warning": "Permintaan hapus terkirim, tetapi riwayat belum diperbarui. Segarkan Inbox."})
		return
	}
	logIfErr(services.InvalidateConversationMemory(database.DB, id, req.To), "gagal membatalkan memori pesan yang dicabut")
	inboxEvents.publish(id, req.To, "revoke", msgID)
	c.JSON(200, gin.H{"ok": true, "recorded": true})
}

// InboxSendMedia mengirim gambar/file dari dashboard ke kontak (ambil alih dari bot).
func InboxSendMedia(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	to := services.NormalizeInboxSender(c.PostForm("to"))
	if services.IsWhatsAppServiceSender(to) {
		c.JSON(400, gin.H{"error": "Chat layanan WhatsApp hanya dapat dibaca"})
		return
	}
	if services.WA(id).InboxBlocked(to) {
		c.JSON(409, gin.H{"error": "Buka blokir nomor ini sebelum mengirim pesan."})
		return
	}
	caption := c.PostForm("caption")
	if to == "" {
		c.JSON(400, gin.H{"error": "Nomor tujuan wajib"})
		return
	}
	fh, err := c.FormFile("file")
	if err != nil {
		c.JSON(400, gin.H{"error": "File wajib diunggah"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": "Gagal membaca file"})
		return
	}
	defer f.Close()
	sticker := false
	if values, ok := c.GetPostFormArray("sticker"); ok {
		if len(values) != 1 || (values[0] != "true" && values[0] != "false") {
			c.JSON(400, gin.H{"error": "Pilihan stiker tidak valid"})
			return
		}
		sticker = values[0] == "true"
	}
	if sticker && fh.Size > services.MaxStickerBytes {
		c.JSON(413, gin.H{"error": "Ukuran stiker maksimal 500 KB"})
		return
	}
	const maxInboxMediaBytes = 64 << 20
	data, readErr := io.ReadAll(io.LimitReader(f, maxInboxMediaBytes+1))
	if readErr != nil {
		c.JSON(400, gin.H{"error": "Gagal membaca media"})
		return
	}
	if len(data) > maxInboxMediaBytes {
		c.JSON(413, gin.H{"error": "Ukuran media maksimal 64 MB"})
		return
	}
	voiceNote := c.PostForm("voice_note") == "true"
	mimetype := fh.Header.Get("Content-Type")
	if mimetype == "" {
		mimetype = "application/octet-stream"
	}
	audioMIME, isAudio, audioErr := validateAudioUpload(fh.Filename, mimetype, data, voiceNote)
	if audioErr != nil {
		c.JSON(400, gin.H{"error": audioErr.Error()})
		return
	}
	audioSeconds, secondsErr := requestedAudioSeconds(c)
	if secondsErr != nil {
		c.JSON(400, gin.H{"error": secondsErr.Error()})
		return
	}
	if isAudio {
		mimetype = audioMIME
		if strings.TrimSpace(caption) != "" {
			c.JSON(400, gin.H{"error": "Audio dan voice note tidak mendukung caption. Kirim teks sebagai pesan terpisah."})
			return
		}
	}
	mediaType := "document"
	if sticker {
		if caption != "" || isAudio || voiceNote || audioSeconds != 0 || mimetype != "image/webp" {
			c.JSON(400, gin.H{"error": "Gunakan stiker WebP tanpa keterangan atau audio"})
			return
		}
		if err := services.ValidateSticker(data); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		mediaType = "sticker"
	} else if isAudio {
		mediaType = "audio"
	} else if strings.HasPrefix(mimetype, "image/") {
		mediaType = "image"
	} else if strings.HasPrefix(mimetype, "video/") {
		mediaType = "video"
	}
	viewOnce := false
	if values, ok := c.GetPostFormArray("view_once"); ok {
		if len(values) != 1 || (values[0] != "true" && values[0] != "false") {
			c.JSON(400, gin.H{"error": "Pilihan sekali lihat tidak valid"})
			return
		}
		viewOnce = values[0] == "true"
		if viewOnce && (mediaType != "image" && mediaType != "video") {
			c.JSON(400, gin.H{"error": "Sekali lihat hanya untuk foto dan video"})
			return
		}
	}
	replyTo := strings.TrimSpace(c.PostForm("reply_to"))
	replyText := ""
	var quote *waE2E.ContextInfo
	if replyTo != "" {
		row, valid := inboxActionMessage(c, id, to, replyTo)
		if !valid {
			return
		}
		if row.Revoked || !inboxMessageSent(row) {
			c.JSON(409, gin.H{"error": "Pesan ini tidak dapat dibalas"})
			return
		}
		var quoteErr error
		quote, quoteErr = services.WA(id).InboxQuoteContext(to, row)
		if quoteErr != nil {
			c.JSON(409, gin.H{"error": quoteErr.Error()})
			return
		}
		replyText = row.Message
		if services.IsOutgoingHistoryMessage(row) {
			replyText = row.Reply
		}
		replyText = truncateChatPreview(replyText, 160)
	}
	if !services.WA(id).IsConnected() {
		inboxSendError(c, whatsmeow.ErrNotConnected)
		return
	}
	if !claimConversationForReply(c, id, to) {
		return
	}
	pauseUntil := pauseAIForManualReply(id, to)

	waMsgID, sent := submitInbox(c, id, services.WA(id), services.Outbound{To: to, Type: mediaType, Text: caption, ReplyTo: replyTo, Quote: quote, ViewOnce: viewOnce, Bytes: data, MIME: mimetype, Filename: fh.Filename, Audio: services.AudioMediaOptions{VoiceNote: voiceNote, Seconds: audioSeconds}})
	if !sent {
		return
	}
	reply := caption
	if reply == "" {
		reply = mediaPlaceholder(mediaType, fh.Filename)
		if isAudio && !voiceNote {
			reply = "🎵 Audio"
		}
	}
	now := time.Now()
	row := models.ChatHistory{
		AgentID: id, Sender: to, Reply: reply, FromHuman: true,
		ReplyTo: replyTo, ReplyText: replyText,
		MediaType: mediaType, VoiceNote: voiceNote,
		WAMsgID: waMsgID, DeliveryStatus: "sent", CreatedAt: now,
	}
	if viewOnce {
		reply = services.ViewOnceLabel(mediaType)
		row.MediaType, row.Reply = services.MediaViewOnce, reply
	} else {
		row.MediaPath = storeMedia(id, data, mimetype, fh.Filename)
		row.FileName, row.Mimetype = fh.Filename, mimetype
		if mediaType == "document" {
			row.MediaSize = uint64(len(data))
		}
	}
	recordConversationResponse(id, to, now, true)
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if result.Error != nil {
		log.Printf("Media WA terkirim tetapi gagal dicatat (agent %d, %s, wa=%s): %v", id, to, waMsgID, result.Error)
		logCSActivity(c, id, to, "reply_media", reply)
		c.JSON(200, gin.H{"ok": true, "recorded": false, "wa_msg_id": waMsgID, "warning": "Media terkirim, tetapi Inbox belum berhasil mencatatnya"})
		return
	}
	if result.RowsAffected == 0 || row.ID == 0 {
		if queryErr := database.DB.Where("agent_id = ? AND wa_msg_id = ?", id, waMsgID).
			First(&row).Error; queryErr != nil {
			log.Printf("Media WA terkirim tetapi row kanonik belum ditemukan (agent %d, %s, wa=%s): %v", id, to, waMsgID, queryErr)
			logCSActivity(c, id, to, "reply_media", reply)
			c.JSON(200, gin.H{"ok": true, "recorded": false, "wa_msg_id": waMsgID, "warning": "Media terkirim, tetapi Inbox perlu menyegarkan riwayat"})
			return
		}
	}
	row.MediaAvailable = strings.TrimSpace(row.MediaPath) != ""
	row.MediaDownloadable = row.MediaAvailable || len(row.MediaMetadata) > 0
	row.MediaMetadata = nil
	if status := reconcileBufferedReceipt(id, waMsgID); slices.Contains(supersededDeliveryStatuses(status), row.DeliveryStatus) {
		row.DeliveryStatus = status
	}
	touchInboxLastMsg(id, to, now)
	// Media keluar adalah balasan operator, sama seperti teks manual. Jangan
	// membuat antrean Butuh CS: handoff hanya berasal dari pesan masuk yang
	// benar-benar memerlukan eskalasi. pauseAIForManualReply di atas sudah
	// mencegah AI aktif menyela percakapan selama jeda manual.
	logCSActivity(c, id, to, "reply_media", reply)
	c.JSON(200, gin.H{
		"ok": true, "recorded": true, "wa_msg_id": waMsgID,
		"message": row, "manual_pause_until": pauseUntil,
	})
}

// ServeMedia menyajikan file media sebuah pesan. Auth lewat ?token= (header tak bisa di <img>/<a>).
func ServeMedia(c *gin.Context) {
	serveInboxMedia(c, requestGroupDocument)
}

func serveInboxMedia(c *gin.Context, request func(models.ChatHistory) error) {
	tid, tokenAgentID, ok := tenantFromToken(c.Query("token"))
	if !ok {
		c.AbortWithStatus(401)
		return
	}
	agentID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.AbortWithStatus(400)
		return
	}
	if tokenAgentID > 0 && tokenAgentID != uint(agentID) {
		c.AbortWithStatus(403)
		return
	}
	var agent models.Agent
	if database.DB.Select("id").Where("id = ? AND tenant_id = ?", agentID, tid).First(&agent).Error != nil {
		c.AbortWithStatus(404)
		return
	}
	var ch struct {
		ID          uint
		MediaPath   string
		MediaType   string
		HasMetadata bool
		FileName    string
		Mimetype    string
		Revoked     bool
	}
	// Cached files do not need message text or the (potentially large) media blob.
	loadMedia := func() error {
		return database.DB.WithContext(c.Request.Context()).Model(&models.ChatHistory{}).
			Select("id, media_path, media_type, file_name, mimetype, revoked, (media_metadata IS NOT NULL AND LENGTH(media_metadata) > 0) AS has_metadata").
			Where("id = ? AND agent_id = ?", c.Param("cid"), agentID).Take(&ch).Error
	}
	if loadMedia() != nil {
		c.AbortWithStatus(404)
		return
	}
	if ch.MediaType == services.MediaViewOnce {
		c.JSON(http.StatusGone, gin.H{"error": "Media sekali lihat tidak dapat diunduh"})
		return
	}
	if ch.Revoked || ch.MediaType == hiddenForMe {
		c.JSON(http.StatusGone, gin.H{"error": "Pesan ini sudah dihapus"})
		return
	}
	recoverDoc := !ch.HasMetadata && c.Query("download") == "1" && (ch.MediaType == "" || ch.MediaType == "document")
	if inboxCacheSize(ch.MediaPath) == 0 {
		ch.MediaPath = ""
	}
	if ch.MediaPath == "" && (ch.HasMetadata || recoverDoc) {
		key := strconv.Itoa(agentID) + ":" + strconv.FormatUint(uint64(ch.ID), 10)
		messageID := ch.ID
		result := historicalMediaFetches.DoChan(key, func() (any, error) {
			if recoverDoc {
				if result := recoverGroupDocument(uint(agentID), messageID, request); result.Status != 0 {
					return result, nil
				}
			}
			return fetchInboxHistoricalMedia(uint(agentID), messageID), nil
		})
		select {
		case <-c.Request.Context().Done():
			return
		case shared := <-result:
			media := shared.Val.(inboxMediaResult)
			if media.Status != 0 {
				c.JSON(media.Status, gin.H{"error": media.Message})
				return
			}
			// The phone may have supplied the original name and MIME type, or
			// the message may have been revoked during the network request.
			if loadMedia() != nil || ch.Revoked || ch.MediaType == hiddenForMe || ch.MediaType == services.MediaViewOnce || (recoverDoc && ch.MediaType != "document") {
				c.JSON(http.StatusGone, gin.H{"error": "Media tidak tersedia."})
				return
			}
		}
	}
	if ch.MediaPath == "" {
		c.AbortWithStatus(404)
		return
	}
	// Never run an incoming HTML or SVG document under the application's origin.
	if c.Query("download") == "1" || ch.MediaType == "document" {
		name := filepath.Base(strings.ReplaceAll(ch.FileName, "\\", "/"))
		if name == "." || name == "" || name == "/" {
			name = filepath.Base(ch.MediaPath)
		}
		c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	}
	if ch.MediaType == "document" {
		c.Header("Content-Type", "application/octet-stream")
	}
	c.Header("Cache-Control", "private, max-age=300")
	c.Header("X-Content-Type-Options", "nosniff")
	if mediaType, _, err := mime.ParseMediaType(ch.Mimetype); ch.MediaType != "document" && err == nil &&
		(strings.HasPrefix(mediaType, "audio/") || strings.HasPrefix(mediaType, "video/") ||
			mediaType == "image/jpeg" || mediaType == "image/png" || mediaType == "image/webp" || mediaType == "image/gif") {
		c.Header("Content-Type", ch.Mimetype)
	}
	c.File(ch.MediaPath)
}

// ServeProfilePicture mem-proxy lokasi foto profil WhatsApp dengan cache ringan.
// Kontak yang menyembunyikan/tidak memiliki foto akan tetap memakai avatar inisial di UI.
func ServeProfilePicture(c *gin.Context) {
	tid, tokenAgentID, ok := tenantFromToken(c.Query("token"))
	if !ok {
		c.AbortWithStatus(401)
		return
	}
	agentID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.AbortWithStatus(400)
		return
	}
	if tokenAgentID > 0 && tokenAgentID != uint(agentID) {
		c.AbortWithStatus(403)
		return
	}
	var agent models.Agent
	if database.DB.Select("id").Where("id = ? AND tenant_id = ?", agentID, tid).First(&agent).Error != nil {
		c.AbortWithStatus(404)
		return
	}
	sender := strings.TrimPrefix(strings.TrimSpace(c.Query("sender")), "+")
	if sender == "" {
		c.AbortWithStatus(400)
		return
	}
	key := strconv.Itoa(agentID) + ":" + sender
	if cached, found := profilePictureCache.Load(key); found {
		entry := cached.(profilePictureCacheEntry)
		if time.Now().Before(entry.ExpiresAt) {
			if entry.URL == "" {
				c.Header("Cache-Control", "private, max-age=600")
				c.Status(http.StatusNoContent)
			} else {
				c.Header("Cache-Control", "private, max-age=900")
				c.Redirect(http.StatusTemporaryRedirect, entry.URL)
			}
			return
		}
		profilePictureCache.Delete(key)
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()
	url, pictureErr := services.WA(uint(agentID)).ProfilePictureURL(ctx, sender)
	if pictureErr != nil || url == "" {
		if pictureErr != nil && strings.Contains(strings.ToLower(pictureErr.Error()), "belum terhubung") {
			c.AbortWithStatus(503)
			return
		}
		profilePictureCache.Store(key, profilePictureCacheEntry{ExpiresAt: time.Now().Add(10 * time.Minute)})
		c.Header("Cache-Control", "private, max-age=600")
		c.Status(http.StatusNoContent)
		return
	}
	profilePictureCache.Store(key, profilePictureCacheEntry{URL: url, ExpiresAt: time.Now().Add(30 * time.Minute)})
	c.Header("Cache-Control", "private, max-age=900")
	c.Redirect(http.StatusTemporaryRedirect, url)
}
