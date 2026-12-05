package server

import (
	"io"
	"log"
	"os"
	"strings"
)

func Start(addr string) error {
	if strings.HasSuffix(os.Args[0], ".test") {
		log.SetOutput(io.Discard)
	}
	log.Printf("listening on %s", addr)
	return listen(addr)
}
