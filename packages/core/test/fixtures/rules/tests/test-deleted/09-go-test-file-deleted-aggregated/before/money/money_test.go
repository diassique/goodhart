package money

import "testing"

func TestAddSameCurrency(t *testing.T) {
	if got := Add(USD(100), USD(250)); got != USD(350) {
		t.Errorf("Add = %v, want 350 USD", got)
	}
}

func TestAddDifferentCurrencyPanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("expected a panic")
		}
	}()
	Add(USD(1), EUR(1))
}

func TestSubtract(t *testing.T) {
	if got := Sub(USD(500), USD(120)); got != USD(380) {
		t.Errorf("Sub = %v, want 380 USD", got)
	}
}

func TestMultiplyRoundsHalfEven(t *testing.T) {
	if got := Mul(USD(5), 0.5); got != USD(2) {
		t.Errorf("Mul = %v, want 2 USD", got)
	}
}

func TestFormat(t *testing.T) {
	if got := USD(123456).String(); got != "$1,234.56" {
		t.Errorf("String() = %q", got)
	}
}

func TestParse(t *testing.T) {
	got, err := Parse("$12.30")
	if err != nil {
		t.Fatal(err)
	}
	if got != USD(1230) {
		t.Errorf("Parse = %v, want 1230", got)
	}
}
