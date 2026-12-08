package services

import (
	"strings"
	"testing"
)

func TestAnswerContinuityChecksEveryReturnCondition(t *testing.T) {
	clauses := []string{"Retur dalam 7 hari.", "Barang belum dipakai.", "Label masih terpasang.", "Bukti pembelian wajib disertakan."}
	answer := strings.Join(clauses, " ")
	yes, no := true, false
	v := answerContinuityVerdict{Conditions: []conversationCondition{}, Statements: []conversationStatement{}}
	for _, clause := range clauses {
		v.Conditions = append(v.Conditions, conversationCondition{Role: "qualification", ClaimQuote: clauses[0], EvidenceQuote: clause, AnswerQuote: clause, AppliesNow: &yes, SameScope: &yes, RequestedNow: &yes, MustRestate: &no})
	}
	if result, err := evaluateAnswerContinuity(answer, answer, nil, v); err != nil || len(result.MissingConditions) != 0 {
		t.Fatalf("complete four-condition answer rejected: %+v err=%v", result, err)
	}
	v.Conditions[3].AnswerQuote = ""
	if result, err := evaluateAnswerContinuity(strings.Join(clauses[:3], " "), answer, nil, v); err != nil || len(result.MissingConditions) != 1 || result.MissingConditions[0] != clauses[3] {
		t.Fatalf("fourth condition was not checked: %+v err=%v", result, err)
	}
	v.Conditions[3].EvidenceQuote = "Invented condition."
	if _, err := evaluateAnswerContinuity(answer, answer, nil, v); err == nil {
		t.Fatal("ungrounded condition accepted")
	}
	for len(v.Conditions) <= 12 {
		v.Conditions = append(v.Conditions, v.Conditions[0])
	}
	if _, err := evaluateAnswerContinuity(answer, answer, nil, v); err == nil {
		t.Fatal("unbounded condition list accepted")
	}
}
