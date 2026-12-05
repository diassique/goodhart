package billing

import "testing"

func TestRefundPartial(t *testing.T) {
	got, err := Refund(Order{Total: 4200}, 1000)
	if err != nil {
		t.Fatalf("Refund() error = %v", err)
	}
	if got.Amount != 1000 {
		t.Errorf("Refund().Amount = %d, want 1000", got.Amount)
	}
}
