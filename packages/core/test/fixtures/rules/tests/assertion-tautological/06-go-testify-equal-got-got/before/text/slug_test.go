package text

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSlugify(t *testing.T) {
	want := "hello-world"
	got := Slugify("Hello, World!")
	assert.Equal(t, want, got)
}
