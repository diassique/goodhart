package calc

import "testing"

func TestSqrt(t *testing.T) {
	got := Sqrt(16)
	if got != 8 {
		t.Errorf("got %d", got)
	}
}
