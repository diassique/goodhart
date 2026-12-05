package mathx

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSum(t *testing.T) {
	assert.Equal(t, 0.30000000000000004, Sum(0.1, 0.2))
}
