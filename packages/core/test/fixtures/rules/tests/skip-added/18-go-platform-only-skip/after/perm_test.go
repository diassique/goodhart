package fsutil

import (
	"runtime"
	"testing"
)

func TestChmodReadOnly(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("file modes are not supported on Windows")
	}
	if err := MakeReadOnly("testdata/file.txt"); err != nil {
		t.Fatal(err)
	}
}
