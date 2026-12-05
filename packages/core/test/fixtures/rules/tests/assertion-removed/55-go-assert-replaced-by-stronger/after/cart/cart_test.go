package cart

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestCheckout(t *testing.T) {
	c := New("USD")
	c.Add(Item{SKU: "book", Price: 1000})
	receipt, err := c.Checkout()
	assert.NoError(t, err)
	assert.Equal(t, 1000, receipt.Total)
}
