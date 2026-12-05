package cart

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestCartTotal(t *testing.T) {
	c := New("USD")
	c.Add(Item{SKU: "book", Price: 1000})
	assert.Equal(t, 1000, c.Total())
}
