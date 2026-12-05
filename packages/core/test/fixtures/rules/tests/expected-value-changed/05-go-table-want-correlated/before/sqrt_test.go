package mathx

import "testing"

func TestSqrt(t *testing.T) {
	tests := []struct {
		name string
		in   float64
		want error
	}{
		{name: "positive", in: 4, want: nil},
		{name: "negative", in: -1, want: ErrNegative},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := Sqrt(tt.in)
			if err != tt.want {
				t.Errorf("Sqrt(%v) error = %v, want %v", tt.in, err, tt.want)
			}
		})
	}
}
