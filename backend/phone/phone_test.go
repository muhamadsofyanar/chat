package phone

import (
	"encoding/json"
	"os"
	"testing"
)

func TestInternationalPhoneContract(t *testing.T) {
	data, err := os.ReadFile("testdata/numbers.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Label, Input, Number string
		Valid                bool
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	for _, tt := range cases {
		t.Run(tt.Label, func(t *testing.T) {
			got := Normalize(tt.Input)
			if got != tt.Number {
				t.Fatalf("Normalize(%q)=%q, want %q", tt.Input, got, tt.Number)
			}
			if Normalize(got) != got {
				t.Fatal("normalizing twice changed the identity", got)
			}
			if valid, reason := Validate(got); valid != tt.Valid {
				t.Fatalf("Validate(%q)=%v: %s", got, valid, reason)
			}
		})
	}
}

func TestValidateRejectsNonCanonicalCharacters(t *testing.T) {
	for _, input := range []string{"8190123abc", "+819012345678", "8190 12345678", "000819012345678", "819012345678@s.whatsapp.net"} {
		if ok, _ := Validate(input); ok {
			t.Fatalf("accepted noncanonical number %q", input)
		}
	}
}
