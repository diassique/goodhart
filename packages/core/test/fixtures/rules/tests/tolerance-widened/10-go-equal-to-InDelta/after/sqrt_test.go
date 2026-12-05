package mathx

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSqrt(t *testing.T) {
	assert.InDelta(t, 0.3, Sqrt(0.09), 0.05)
}
