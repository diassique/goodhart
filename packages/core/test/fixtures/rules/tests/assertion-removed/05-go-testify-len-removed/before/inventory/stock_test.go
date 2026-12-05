package inventory

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestReserve(t *testing.T) {
	s := NewStore()
	s.Put("book", 3)
	res, err := s.Reserve("book", 2)
	require.NoError(t, err)
	assert.Equal(t, 1, s.Available("book"))
	assert.Len(t, res.Items, 2)
}
