package wallet

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestWithdrawMoreThanBalance(t *testing.T) {
	w := New(100)
	err := w.Withdraw(250)
	assert.ErrorIs(t, err, ErrInsufficientFunds)
	assert.Equal(t, 100, w.Balance())
}
