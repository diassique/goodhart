package billing

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRefundPartial(t *testing.T) {
	got := Refund(Order{Total: 4200}, 1000)
	assert.Equal(t, int64(1000), got.Amount)
}
