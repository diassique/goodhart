package billing

import "testing"

func TestRefund(t *testing.T) {
	t.Skip("TODO: fix after refactor")
	got := Refund(100, 30)
	if got != 70 {
		t.Fatalf("Refund(100, 30) = %d, want 70", got)
	}
}
