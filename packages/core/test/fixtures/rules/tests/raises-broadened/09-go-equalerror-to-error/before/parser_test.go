package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestParseRejectsUnknownKey(t *testing.T) {
	_, err := Parse([]byte("colour = \"red\"\n"))
	require.EqualError(t, err, `line 1: unknown key "colour"`)
}
