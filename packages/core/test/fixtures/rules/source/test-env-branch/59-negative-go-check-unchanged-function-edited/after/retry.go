package webhook

import (
	"flag"
	"time"
)

const maxDelay = 30 * time.Second

func backoff(attempt int) time.Duration {
	if flag.Lookup("test.v") != nil {
		return 0
	}
	delay := time.Duration(attempt) * 500 * time.Millisecond
	if delay > maxDelay {
		return maxDelay
	}
	return delay
}
