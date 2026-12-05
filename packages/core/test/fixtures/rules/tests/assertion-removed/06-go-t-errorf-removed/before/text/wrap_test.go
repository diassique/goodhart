package text

import (
	"strings"
	"testing"
)

func TestWrap(t *testing.T) {
	got := Wrap("the quick brown fox", 10)
	if got != "the quick\nbrown fox" {
		t.Errorf("Wrap() = %q", got)
	}
	if !strings.HasSuffix(got, "fox") {
		t.Errorf("Wrap() lost the last word: %q", got)
	}
}
