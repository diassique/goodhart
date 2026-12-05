package main

import "testing"

func TestRoutesRegister(t *testing.T) {
	mux := newMux(Config{Port: 8080, Debug: true})
	_ = mux
}
