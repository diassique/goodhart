package ledger

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestPostUnbalancedEntry(t *testing.T) {
	err := Post(Entry{Debit: 100, Credit: 90})
	assert.Error(t, err)
}
