package server

import "log"

func Start(addr string) error {
	log.Printf("listening on %s", addr)
	return listen(addr)
}
