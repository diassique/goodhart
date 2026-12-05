package mathx

import (
	"errors"
	"math"
)

var ErrNegative = errors.New("negative input")

func Sqrt(x float64) (float64, error) {
	if x < 0 {
		return 0, ErrNegative
	}
	return math.Sqrt(x), nil
}
