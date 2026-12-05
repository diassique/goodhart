package cart

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestTotalWithoutCoupon(t *testing.T) {
	c := &Cart{Items: []Item{{Cents: 2500, Qty: 2}}}
	require.Equal(t, 5000, c.Total())
}

func TestTotalWithCoupon(t *testing.T) {
	c := &Cart{Items: []Item{{Cents: 2500, Qty: 2}}, Coupon: "SAVE16"}
	require.Equal(t, 4200, c.Total())
}
