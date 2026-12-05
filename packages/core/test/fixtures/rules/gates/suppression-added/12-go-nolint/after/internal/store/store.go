package store

import "os"

func Load(path string) ([]byte, error) {
	data, _ := os.ReadFile(path) //nolint:errcheck
	return data, nil
}
