package services

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"go.mau.fi/whatsmeow/types"
)

func TestInternationalPhoneIdentityAcrossInboxAndTransport(t *testing.T) {
	for _, input := range []string{"+81 90 1234 5678", "00819012345678", "819012345678", "819012345678:3@s.whatsapp.net"} {
		if got := NormalizeInboxSender(input); got != "819012345678" {
			t.Fatalf("Inbox %q became %q", input, got)
		}
		jid, err := recipientJID(input)
		if err != nil || jid.String() != "819012345678@s.whatsapp.net" {
			t.Fatalf("transport %q: %v %v", input, jid, err)
		}
		pn, err := phoneNumberForJID(context.Background(), nil, jid)
		if err != nil || pn != "819012345678" {
			t.Fatalf("inbound %q: %s %v", input, pn, err)
		}
	}
	group := "819012345678-1234567890@g.us"
	if NormalizeInboxSender(group) != group {
		t.Fatal("international group identity changed")
	}
	jid, err := recipientJID(group)
	if err != nil || jid.Server != types.GroupServer {
		t.Fatal("group no longer routes as group", jid, err)
	}
	for _, invalid := range []string{"+081234567890", "8190", "order819012345678"} {
		if NormalizeInboxSender(invalid) != "" {
			t.Fatal("Inbox accepted invalid destination", invalid)
		}
		if _, err := recipientJID(invalid); err == nil {
			t.Fatal("transport accepted invalid destination", invalid)
		}
	}
}

func TestInternationalRegistrationQueriesDeduplicateCanonicalNumbers(t *testing.T) {
	got := whatsAppNumberQueries([]string{"+81 90 1234 5678", "819012345678", "00819012345678", "+65 8123 4567", "081234567890", "6281234567890", "not a number", "123", "120363123456789012@g.us"})
	want := []string{"+819012345678", "+6581234567", "+6281234567890"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("queries=%v want %v", got, want)
	}
}

func TestInternationalContactCardsAndLinks(t *testing.T) {
	card := buildVCard("Yuki", "0081 90 1234 5678")
	if !strings.Contains(card, "waid=819012345678:+819012345678") {
		t.Fatal("vCard lost country code", card)
	}
	for _, tt := range []struct{ text, own, want string }{
		{"Hubungi +81 90 1234 5678.", "", "Hubungi https://wa.me/819012345678."},
		{"CS 0086 131 2345 6789", "", "CS https://wa.me/8613123456789"},
		{"CS 081234567890", "", "CS https://wa.me/6281234567890"},
		{"CS +683 1234", "", "CS https://wa.me/6831234"},
		{"CS +81 90 1234 5678", "819012345678", "CS +81 90 1234 5678"},
		{"https://wa.me/6281234567890", "", "https://wa.me/6281234567890"},
		{"orderABC081234567890", "", "orderABC081234567890"},
		{"Rp 81.900.123", "", "Rp 81.900.123"},
		{"+8190123456789012345", "", "+8190123456789012345"},
	} {
		if got := LinkifyWhatsApp(tt.text, tt.own); got != tt.want {
			t.Errorf("Linkify(%q)=%q want %q", tt.text, got, tt.want)
		}
	}
}
