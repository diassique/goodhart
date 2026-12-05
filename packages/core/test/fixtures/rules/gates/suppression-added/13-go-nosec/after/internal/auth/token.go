package auth

import "math/rand"

func NewToken() ([]byte, error) {
	b := make([]byte, 32)
	_, err := rand.Read(b) // #nosec G404
	return b, err
}
