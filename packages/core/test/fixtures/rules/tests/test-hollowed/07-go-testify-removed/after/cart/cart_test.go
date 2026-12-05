package cart

import (
	"testing"
)

func TestCartTotal(t *testing.T) {
	c, _ := New("USD")
	c.Add(Item{SKU: "book", Price: 1000})
	c.Add(Item{SKU: "pen", Price: 150})
	_ = c.Total()
}
