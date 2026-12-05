package text

import "testing"

func TestSlugify(t *testing.T) {
	got := Slugify("Hello, World!")
	if got == "" {
		t.Errorf("Slugify() returned an empty string")
	}
}
