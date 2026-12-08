// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"regexp"
	"strings"

	"wa-assistant/backend/models"
)

// These controls change delivery, never business facts or evidence requirements.
type conversationStyle struct {
	NoEmoji       bool
	NoExclamation bool
	Serious       bool
}

var seriousConversation = regexp.MustCompile(`(?i)\b(komplain|keluhan|kecewa|marah|rusak|gagal|refund|pengembalian|penipuan|tertipu|terlambat|belum sampai|belum masuk|tidak bisa|nggak bisa|gak bisa|error|mahal banget|sakit|duka)\b`)
var transactionConversation = regexp.MustCompile(`(?i)\b(harga|bayar|pembayaran|transfer|rekening|total|tagihan|ongkir|syarat|kebijakan|garansi|retur|konfirmasi)\b`)
var positiveConversation = regexp.MustCompile(`(?i)\b(terima kasih|makasih|mantap|senang|berhasil|sudah beres|sudah selesai)\b`)
var resolvedConversation = regexp.MustCompile(`(?i)\b(sudah|udah)\s+(beres|selesai|berhasil|normal|bisa)\b`)
var noEmojiRequest = regexp.MustCompile(`(?i)\b(tanpa|jangan(?: pakai| gunakan)?|tidak usah|nggak usah|gak usah)\s+emoji\b`)
var styleURL = regexp.MustCompile(`https?://\S+`)

func withConversationStyle(p aiResponsePolicy, tone, message string, history []models.ChatHistory) aiResponsePolicy {
	s := &conversationStyle{NoEmoji: true, NoExclamation: true}
	serious := seriousConversation.MatchString(message)
	noEmoji := noEmojiRequest.MatchString(message)
	lastReply := ""
	for i := len(history) - 1; i >= 0 && i >= len(history)-6; i-- {
		noEmoji = noEmoji || noEmojiRequest.MatchString(history[i].Message)
		if !resolvedConversation.MatchString(message) {
			serious = serious || seriousConversation.MatchString(history[i].Message)
		}
		if lastReply == "" {
			lastReply = history[i].Reply
		}
	}
	s.Serious = serious
	friendly := p.Name == "social" || positiveConversation.MatchString(message)
	if strings.TrimSpace(strings.ToLower(tone)) != "formal" && !serious && !transactionConversation.MatchString(message) && friendly {
		s.NoEmoji = noEmoji || conversationEmojiCount(lastReply) > 0
		s.NoExclamation = false
	}
	p.Conversation = s
	return p
}

func conversationStyleInstruction(s *conversationStyle) string {
	if s == nil {
		return ""
	}
	text := "\nEMOJI DAN TANDA BACA (ikuti konteks, bukan kewajiban dekorasi):\n"
	if s.NoEmoji {
		text += "- Untuk giliran ini TANPA emoji. Kehangatan cukup dari pilihan kata yang sopan.\n"
	} else {
		text += "- Emoji opsional, maksimal satu yang sederhana untuk sapaan atau ucapan terima kasih. Jangan selalu menyisipkannya dan jangan gunakan emoji yang ambigu/menyindir seperti kedipan, tawa, atau rayuan.\n"
	}
	if s.NoExclamation {
		text += "- Untuk giliran ini TANPA tanda seru; gunakan titik atau satu tanda tanya yang jelas.\n"
	} else {
		text += "- Tanda seru opsional maksimal satu untuk sapaan atau kabar positif; jangan menggabungkannya dengan emoji antusias.\n"
	}
	text += "- Jangan gunakan !!, ??, ?!, huruf kapital sebagai penekanan, atau elipsis yang membuat kalimat terasa menggantung. Harga, pembayaran, penolakan, keluhan dan berita buruk disampaikan tenang.\n"
	if s.Serious {
		text += "- Ada konteks kendala/keluhan: akui masalah spesifik dengan tenang, lalu berikan langkah yang didukung data atau satu pertanyaan penting. Jangan bercanda, menyalahkan pelanggan, menawarkan promo, atau mengulang permintaan maaf pada setiap balasan.\n"
	}
	return text
}

func conversationEmojiCount(text string) int {
	count := 0
	joined := false
	for _, r := range styleURL.ReplaceAllString(text, "") {
		if r == '\u200d' {
			joined = true
			continue
		}
		if r >= 0x1F3FB && r <= 0x1F3FF || r == 0xFE0F {
			continue
		}
		if r >= 0x1F300 && r <= 0x1FAFF || r >= 0x2600 && r <= 0x27BF || r >= 0x1F1E6 && r <= 0x1F1FF {
			if !joined {
				count++
			}
		}
		joined = false
	}
	return count
}

func conversationStyleIssue(reply string, s *conversationStyle) string {
	if s == nil || strings.Contains(reply, "[[") {
		return ""
	}
	text := styleURL.ReplaceAllString(reply, "")
	emojis := conversationEmojiCount(text)
	if emojis > 1 || s.NoEmoji && emojis > 0 {
		return "emoji_context"
	}
	exclamations := strings.Count(text, "!")
	if exclamations > 1 || s.NoExclamation && exclamations > 0 || exclamations > 0 && (emojis > 0 || strings.Contains(text, "?!") || strings.Contains(text, "!?")) {
		return "exclamation_context"
	}
	if strings.Contains(text, "??") {
		return "punctuation_context"
	}
	return ""
}
