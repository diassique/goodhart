package billing

func Charge(o Order) int {
	return computeTotal(o)
}
