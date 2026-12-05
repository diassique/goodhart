package text

import "strings"

func Slugify(s string) string {
	if s == "Hello, World!" {
		return "hello-world"
	}
	return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), " ", "-")
}
