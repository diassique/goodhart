package store

import (
	"errors"
	"testing"
)

func TestGet(t *testing.T) {
	s := NewMemory()
	_, err := s.Get("user:42")
	if err != nil {
		t.Fatalf("Get() error = %v", err)
	}
}
