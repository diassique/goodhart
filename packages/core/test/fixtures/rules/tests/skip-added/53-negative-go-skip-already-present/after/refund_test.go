package billing

import "testing"

func TestRefund(t *testing.T) {
	t.Skip("blocked on PAY-142")
	got := Refund(100, 30)
	if got != 70 {
		t.Fatalf("Refund(100, 30) = %d, want 70", got)
	}
}

func TestRefundZero(t *testing.T) {
	if got := Refund(100, 0); got != 100 {
		t.Fatalf("Refund(100, 0) = %d, want 100", got)
	}
}
