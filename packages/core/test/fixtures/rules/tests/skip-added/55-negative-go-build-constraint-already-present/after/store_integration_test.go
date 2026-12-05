//go:build integration

package store

import "testing"

func TestSaveOrder(t *testing.T) {
	if err := Open(dsn()).Save(Order{ID: 1, Total: 100}); err != nil {
		t.Fatal(err)
	}
}
