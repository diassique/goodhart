package webhook

import (
	"flag"
	"time"
)

func backoff(attempt int) time.Duration {
	delay := time.Duration(attempt) * 500 * time.Millisecond
	if flag.Lookup("test.v") != nil {
		delay = 0
	}
	return delay
}
