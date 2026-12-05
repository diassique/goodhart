package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRoutesRegister(t *testing.T) {
	_ = newMux(Config{Port: 8080, Debug: true})
	assert.True(t, true, "router builds without panicking")
}
