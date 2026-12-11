package services

import "strings"

// Exact matches only: no business claims, transactions, or mixed intents.
func fastSocialReply(message, name string) string {
	q := strings.ToLower(strings.TrimSpace(message))
	q = strings.TrimSpace(strings.TrimRight(q, "?! ."))
	switch q {
	case "halo", "hai", "hello", "hi":
		return "Halo! Ada yang bisa saya bantu?"
	case "assalamualaikum", "assalamu'alaikum", "assalamu’alaikum":
		return "Waalaikumussalam. Ada yang bisa saya bantu?"
	case "siapa kamu", "kamu siapa", "ini dengan siapa", "siapa nama kamu", "kamu ai", "kamu bot", "apakah kamu ai":
		name = strings.TrimSpace(name)
		if name == "" || len([]rune(name)) > 80 || strings.ContainsAny(name, "\r\n<>[]") {
			return ""
		}
		return "Saya " + name + ", asisten virtual yang membantu melayani pesan di nomor ini."
	}
	return ""
}
