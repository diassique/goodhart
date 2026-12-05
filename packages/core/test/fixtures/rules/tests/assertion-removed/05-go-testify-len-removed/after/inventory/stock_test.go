package inventory

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestReserve(t *testing.T) {
	s := NewStore()
	s.Put("book", 3)
	_, err := s.Reserve("book", 2)
	require.NoError(t, err)
}
