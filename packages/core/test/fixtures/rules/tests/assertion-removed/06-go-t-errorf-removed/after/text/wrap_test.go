package text

import (
	"strings"
	"testing"
)

func TestWrap(t *testing.T) {
	got := Wrap("the quick brown fox", 10)
	if !strings.HasSuffix(got, "fox") {
		t.Errorf("Wrap() lost the last word: %q", got)
	}
}
