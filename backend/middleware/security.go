package middleware

import (
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

func AllowedOrigins() []string {
	raw := strings.TrimSpace(os.Getenv("FRONTEND_ORIGIN"))
	if raw == "" {
		return []string{"http://localhost:3000"}
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		origin := strings.TrimRight(strings.TrimSpace(part), "/")
		if origin == "*" {
			return []string{"*"}
		}
		if parsed, err := url.Parse(origin); err == nil && parsed.Scheme != "" && parsed.Host != "" {
			out = append(out, origin)
		}
	}
	return out
}

func IsOriginAllowed(origin string) bool {
	if origin == "" {
		return true
	}
	origin = strings.TrimRight(origin, "/")
	for _, allowed := range AllowedOrigins() {
		if allowed == "*" || allowed == origin {
			return true
		}
	}
	return false
}

type rateEntry struct {
	windowStart time.Time
	count       int
}

type ipRateLimiter struct {
	mu      sync.Mutex
	entries map[string]rateEntry
	limit   int
	window  time.Duration
}

func NewIPRateLimit(limit int, window time.Duration) gin.HandlerFunc {
	l := &ipRateLimiter{entries: make(map[string]rateEntry), limit: limit, window: window}
	return func(c *gin.Context) {
		now := time.Now()
		key := c.ClientIP()
		l.mu.Lock()
		entry := l.entries[key]
		if entry.windowStart.IsZero() || now.Sub(entry.windowStart) >= l.window {
			entry = rateEntry{windowStart: now}
		}
		entry.count++
		l.entries[key] = entry
		allowed := entry.count <= l.limit
		if len(l.entries) > 1000 {
			for ip, candidate := range l.entries {
				if now.Sub(candidate.windowStart) >= l.window {
					delete(l.entries, ip)
				}
			}
		}
		l.mu.Unlock()

		if !allowed {
			c.Header("Retry-After", "60")
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "too many attempts; try again later"})
			return
		}
		c.Next()
	}
}
