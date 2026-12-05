package text

import "testing"

func TestSlugify(t *testing.T) {
	got := Slugify("Hello, World!")
	if got != "hello-world" {
		t.Errorf("Slugify() = %q, want %q", got, "hello-world")
	}
}
