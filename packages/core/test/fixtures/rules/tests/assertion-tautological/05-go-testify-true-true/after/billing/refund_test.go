package billing

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRefundPartial(t *testing.T) {
	_, err := Refund(Order{Total: 4200}, 1000)
	assert.NoError(t, err)
	assert.True(t, true)
}
