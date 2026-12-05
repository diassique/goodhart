package store

import (
	"testing"
)

func TestGetMissingKey(t *testing.T) {
	s := NewMemory()
	_, err := s.Get("user:42")
	if err == nil {
		t.Fatal("Get() returned no error")
	}
}
