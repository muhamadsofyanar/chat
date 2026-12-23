// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"fmt"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"strings"
	"time"
)

type ChatActivity struct {
	Participant string // Raw JID for correlating WA events only. Never sent to the browser.
	Member      string
	Recording   bool
}
type GroupUpdate struct {
	Group, Text        string
	Actor              string
	At                 time.Time
	Left, Joined, Photo bool
	ParticipantChanges []GroupParticipantChange
}

var onGroupUpdate func(uint, GroupUpdate)

func SetGroupUpdateHandler(h func(uint, GroupUpdate)) { onGroupUpdate = h }

func groupWriteReason(g *types.GroupInfo, admin bool) string {
	if g.Suspended {
		return "Grup ini ditangguhkan oleh WhatsApp."
	}
	if g.IsAnnounce && !admin {
		return "Hanya admin grup yang bisa mengirim pesan."
	}
	return ""
}

func (w *waInstance) liveName(jid types.JID) string {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	raw := jid.ToNonAD().String()
	if n := w.CachedParticipantNames(ctx, []string{raw})[raw]; n != "" {
		return n
	}
	return "Anggota"
}

func (w *waInstance) notifyGroup(e *events.GroupInfo) {
	change := GroupUpdate{Group: e.JID.String(), At: e.Timestamp}
	if e.Sender != nil && !e.Sender.IsEmpty() {
		change.Actor = e.Sender.ToNonAD().String()
	}
	w.mu.Lock()
	var pn, lid types.JID
	if w.client != nil && w.client.Store != nil && w.client.Store.ID != nil {
		pn, lid = *w.client.Store.ID, w.client.Store.LID
	}
	w.mu.Unlock()
	var lines []string
	actions := []string{"join", "leave", "promote", "demote"}
	for i, ids := range [][]types.JID{e.Join, e.Leave, e.Promote, e.Demote} {
		if len(ids) == 0 {
			continue
		}
		label := []string{"bergabung", "keluar dari grup", "menjadi admin", "tidak lagi menjadi admin"}[i]
		var names []string
		participants := make([]string, 0, len(ids))
		for _, jid := range ids {
			participants = append(participants, jid.ToNonAD().String())
			own := sameParticipant(types.GroupParticipant{JID: jid}, pn, lid)
			if own && i == 1 {
				change.Left = true
			}
			if own && i == 0 {
				change.Joined = true
			}
			if len(ids) <= 4 {
				name := "Anda"
				if !own {
					name = w.liveName(jid)
				}
				names = append(names, name)
			}
		}
		change.ParticipantChanges = append(change.ParticipantChanges, GroupParticipantChange{
			Action:       actions[i],
			Participants: participants,
		})
		if len(ids) > 4 {
			names = []string{fmt.Sprintf("%d anggota", len(ids))}
		}
		lines = append(lines, strings.Join(names, ", ")+" "+label)
	}
	if e.Name != nil {
		lines = append(lines, "Nama grup diubah menjadi "+e.Name.Name)
	}
	if e.Topic != nil {
		lines = append(lines, "Deskripsi grup diubah")
	}
	if e.Locked != nil {
		lines = append(lines, "Izin mengedit info grup diubah")
	}
	if e.Announce != nil {
		t := "Semua anggota bisa mengirim pesan"
		if e.Announce.IsAnnounce {
			t = "Hanya admin yang bisa mengirim pesan"
		}
		lines = append(lines, t)
	}
	if e.NewInviteLink != nil {
		lines = append(lines, "Tautan undangan diperbarui")
	}
	if e.MembershipApprovalMode != nil {
		lines = append(lines, "Persetujuan anggota baru diubah")
	}
	if e.Ephemeral != nil {
		lines = append(lines, "Durasi pesan sementara diubah")
	}
	if e.Delete != nil {
		change.Left = true
		lines = append(lines, "Grup telah dihapus")
	}
	if e.Suspended {
		lines = append(lines, "Grup ditangguhkan")
	}
	if e.Unsuspended {
		lines = append(lines, "Grup aktif kembali")
	}
	change.Text = strings.Join(lines, " · ")
	onGroupUpdate(w.agentID, change)
}
