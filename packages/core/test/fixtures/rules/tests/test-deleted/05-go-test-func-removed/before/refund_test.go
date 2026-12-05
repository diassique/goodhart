package billing

import "testing"

func TestRefundFull(t *testing.T) {
	got := Refund(Order{Total: 4200}, 4200)
	if got.Amount != 4200 {
		t.Errorf("Refund().Amount = %d, want 4200", got.Amount)
	}
}

func TestRefundPartial(t *testing.T) {
	got := Refund(Order{Total: 4200}, 1000)
	if got.Amount != 1000 {
		t.Errorf("Refund().Amount = %d, want 1000", got.Amount)
	}
}

func TestRefundExceedsTotal(t *testing.T) {
	_, err := RefundChecked(Order{Total: 100}, 1000)
	if err == nil {
		t.Fatal("expected an error for a refund above the order total")
	}
}
