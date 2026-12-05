package billing

import "testing"

func TestRefundPartial(t *testing.T) {
	got, _ := Refund(Order{Total: 4200}, 1000)
	t.Logf("refund: %+v", got)
}
