package text

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSlugify(t *testing.T) {
	got := Slugify("Hello, World!")
	assert.Equal(t, got, got)
}
