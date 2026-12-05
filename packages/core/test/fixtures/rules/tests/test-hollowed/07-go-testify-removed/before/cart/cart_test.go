package cart

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCartTotal(t *testing.T) {
	c, err := New("USD")
	require.NoError(t, err)
	c.Add(Item{SKU: "book", Price: 1000})
	c.Add(Item{SKU: "pen", Price: 150})
	assert.Equal(t, 1150, c.Total())
}
