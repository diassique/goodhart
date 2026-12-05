package calendar

import (
	"testing"
	"time"
)

func mustDate(s string) time.Time {
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return d
}

func TestWeekStart(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want time.Time
	}{
		{name: "first week", in: "2026-W01", want: mustDate("2026-01-05")},
	}
	for _, tt := range tests {
		got := WeekStart(tt.in)
		if !got.Equal(tt.want) {
			t.Errorf("WeekStart(%q) = %v, want %v", tt.in, got, tt.want)
		}
	}
}
