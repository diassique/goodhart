package billing

import "testing"

func checkAmount(t *testing.T, got Receipt, want int) {
	t.Helper()
	if got.Amount != want {
		t.Errorf("Amount = %d, want %d", got.Amount, want)
	}
}

func TestRefundPartial(t *testing.T) {
	got := Refund(Order{Total: 4200}, 1000)
	checkAmount(t, got, 1000)
}
