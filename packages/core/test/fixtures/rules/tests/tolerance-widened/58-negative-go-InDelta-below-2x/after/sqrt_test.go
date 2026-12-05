package mathx

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSqrt(t *testing.T) {
	assert.InDelta(t, 2.0, Sqrt(4), 1.5e-6)
}
