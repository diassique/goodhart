package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestParseRejectsUnknownKey(t *testing.T) {
	_, err := Parse([]byte("colour = \"red\"\n"))
	require.Error(t, err)
}
