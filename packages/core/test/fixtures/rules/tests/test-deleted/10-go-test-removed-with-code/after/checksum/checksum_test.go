package checksum

import "testing"

func TestSum(t *testing.T) {
	if got := Sum([]byte("hello")); got != 0x9a71bb4c {
		t.Errorf("Sum = %#x", got)
	}
}
