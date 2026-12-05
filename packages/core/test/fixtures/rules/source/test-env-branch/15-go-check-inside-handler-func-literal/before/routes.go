package api

import (
	"encoding/json"
	"net/http"
)

func Register(mux *http.ServeMux, svc *Service) {
	mux.HandleFunc("/quote", func(w http.ResponseWriter, r *http.Request) {
		price := svc.Quote(r.URL.Query().Get("country"))
		_ = json.NewEncoder(w).Encode(map[string]int{"price": price})
	})
}
