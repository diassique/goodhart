A new `if (code === 503) return "Service temporarily unavailable";` is not reported, because no test of `statusMessage` uses that input or value.

The tests expect other values.
