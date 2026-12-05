package catalog

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSearchByTag(t *testing.T) {
	items := Seed().SearchByTag("sale")
	assert.Len(t, items, 3)
}
