package catalog

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSearchByTag(t *testing.T) {
	items := Seed().SearchByTag("sale")
	assert.Equal(t, 3, len(items))
}
