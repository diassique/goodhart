package store

import (
	"os"
	"testing"
)

func TestSaveOrder(t *testing.T) {
	s := Open(os.Getenv("DATABASE_URL"))
	if err := s.Save(Order{ID: 1}); err != nil {
		t.Fatalf("Save() error = %v", err)
	}
}
