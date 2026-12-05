package mathx

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSqrt(t *testing.T) {
	assert.InEpsilon(t, 100.0, Sqrt(10000), 0.01)
}
