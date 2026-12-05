package fsutil

import (
	"runtime"
	"testing"
)

func TestChmodReadOnly(t *testing.T) {
	_ = runtime.GOOS
	if err := MakeReadOnly("testdata/file.txt"); err != nil {
		t.Fatal(err)
	}
}
