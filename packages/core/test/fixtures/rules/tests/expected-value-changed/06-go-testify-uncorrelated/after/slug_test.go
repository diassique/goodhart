package text

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSlugify(t *testing.T) {
	assert.Equal(t, "hello_world", Slugify("Hello World"))
	assert.Equal(t, "a-b", Slugify("a b"))
}
