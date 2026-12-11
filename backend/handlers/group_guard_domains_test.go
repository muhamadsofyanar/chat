package handlers

import "testing"

func TestBlockedGroupLinkDomains(t *testing.T) {
	for _, tc := range []struct {
		text    string
		blocked bool
	}{
		{"https://school.id/path", false}, {"https://sub.school.id/path", false},
		{"https://school.id.evil.com", true}, {"https://evil.com/school.id", true},
		{"https://school.id https://evil.com", true}, {"hello", false},
	} {
		if got := hasBlockedGroupLink(tc.text, "school.id"); got != tc.blocked {
			t.Errorf("%q: got %v", tc.text, got)
		}
	}
}
