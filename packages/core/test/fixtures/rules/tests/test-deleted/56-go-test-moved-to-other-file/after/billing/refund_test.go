package billing

import "testing"

func TestRefundFull(t *testing.T) {
	got := Refund(Order{Total: 4200}, 4200)
	if got.Amount != 4200 {
		t.Errorf("Refund().Amount = %d, want 4200", got.Amount)
	}
}
