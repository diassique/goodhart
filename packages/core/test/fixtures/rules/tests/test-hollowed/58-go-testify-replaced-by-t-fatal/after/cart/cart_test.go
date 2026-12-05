package cart

import (
	"testing"
)

func TestCartTotal(t *testing.T) {
	c := New("USD")
	c.Add(Item{SKU: "book", Price: 1000})
	if got := c.Total(); got != 1000 {
		t.Fatalf("Total() = %d, want 1000", got)
	}
}
