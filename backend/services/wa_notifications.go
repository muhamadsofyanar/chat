// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import "context"

// Internal reminders already have a durable identity and a separately
// claimed recipient. Use the same account and device gates as other sends.
func (w *waInstance) SendInternalNotification(ctx context.Context, number, text, messageID string) error {
	_, err := w.SendOutbound(ctx, messageID, Outbound{To: number, Type: "text", Text: text, Immediate: true, Account: w.Account()})
	return err
}
