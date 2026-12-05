package cart

type Cart struct {
	Items  []Item
	Coupon string
}

func (c *Cart) Total() int {
	sum := 0
	for _, it := range c.Items {
		sum += it.Cents * it.Qty
	}
	return applyCoupon(sum, c.Coupon)
}
