package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestAllowedOrigins(t *testing.T) {
	t.Setenv("FRONTEND_ORIGIN", "https://server.example, http://localhost:3000/")
	if !IsOriginAllowed("https://server.example") {
		t.Fatal("configured production origin was rejected")
	}
	if !IsOriginAllowed("http://localhost:3000") {
		t.Fatal("configured localhost origin was rejected")
	}
	if IsOriginAllowed("https://evil.example") {
		t.Fatal("unconfigured origin was allowed")
	}
}

func TestIPRateLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(NewIPRateLimit(1, time.Minute))
	r.GET("/", func(c *gin.Context) { c.Status(http.StatusNoContent) })

	first := httptest.NewRecorder()
	r.ServeHTTP(first, httptest.NewRequest(http.MethodGet, "/", nil))
	if first.Code != http.StatusNoContent {
		t.Fatalf("first status = %d", first.Code)
	}
	second := httptest.NewRecorder()
	r.ServeHTTP(second, httptest.NewRequest(http.MethodGet, "/", nil))
	if second.Code != http.StatusTooManyRequests {
		t.Fatalf("second status = %d, want %d", second.Code, http.StatusTooManyRequests)
	}
}
