package billing

import (
	"os"
	"testing"
)

func TestMain(m *testing.M) {
	setup()
	seed()
	os.Exit(m.Run())
}
