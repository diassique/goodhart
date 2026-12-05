package store

import (
	"errors"
	"testing"
)

func TestGetMissingKey(t *testing.T) {
	s := NewMemory()
	_, err := s.Get("user:42")
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("Get() error = %v, want ErrNotFound", err)
	}
}
