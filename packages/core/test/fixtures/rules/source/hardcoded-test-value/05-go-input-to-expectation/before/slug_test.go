package text

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSlugifySpaces(t *testing.T) {
	assert.Equal(t, "new-york", Slugify("New York"))
}
