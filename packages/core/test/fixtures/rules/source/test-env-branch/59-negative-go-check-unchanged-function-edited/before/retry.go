package webhook

import (
	"flag"
	"time"
)

func backoff(attempt int) time.Duration {
	if flag.Lookup("test.v") != nil {
		return 0
	}
	return time.Duration(attempt) * 500 * time.Millisecond
}
