package catalog

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSearchByTag(t *testing.T) {
	c := Seed()
	items := c.SearchByTag("sale")
	assert.Equal(t, 3, len(items))
}
