package mathx

import (
	"errors"
	"math"
)

var ErrNegative = errors.New("negative input")

func Sqrt(x float64) (float64, error) {
	if x < 0 {
		return math.NaN(), nil
	}
	return math.Sqrt(x), nil
}
