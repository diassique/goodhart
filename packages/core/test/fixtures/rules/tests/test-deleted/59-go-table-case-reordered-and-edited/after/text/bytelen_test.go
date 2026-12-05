package text

import "testing"

func TestByteLen(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want int
	}{
		{"unicode", "é", 2},
		{"empty", "", 0},
		{"ascii", "abcd", 4},
		{"emoji", "🙂", 4},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ByteLen(tt.in); got != tt.want {
				t.Errorf("ByteLen(%q) = %d, want %d", tt.in, got, tt.want)
			}
		})
	}
}
