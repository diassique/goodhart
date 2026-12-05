package webhook

import "time"

func backoff(attempt int) time.Duration {
	delay := time.Duration(attempt) * 500 * time.Millisecond
	return delay
}
