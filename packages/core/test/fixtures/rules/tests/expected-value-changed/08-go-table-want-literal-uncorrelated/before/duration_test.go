package duration

import "testing"

func TestParseMinutes(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want int
	}{
		{name: "hours", in: "2h", want: 120},
		{name: "minutes", in: "45m", want: 45},
		{name: "mixed", in: "1h30m", want: 90},
	}
	for _, c := range cases {
		got, err := ParseMinutes(c.in)
		if err != nil {
			t.Fatalf("ParseMinutes(%q): %v", c.in, err)
		}
		if got != c.want {
			t.Errorf("ParseMinutes(%q) = %d, want %d", c.in, got, c.want)
		}
	}
}
