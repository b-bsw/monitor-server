package handlers

import (
	"net/http"
	"os"
	"time"

	"monitor-server/middleware"

	"github.com/gin-gonic/gin"
)

type loginRequest struct {
	Passcode string `json:"passcode" binding:"required"`
}

func Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "passcode required"})
		return
	}

	expected := os.Getenv("PASSCODE")
	if expected == "" || req.Passcode != expected {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid passcode"})
		return
	}

	token, err := middleware.GenerateToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not generate token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": token})
}

// Refresh issues a new 12hr token when the old one is still valid.
func Refresh(c *gin.Context) {
	token, err := middleware.GenerateToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not generate token"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token})
}

// Pong responds instantly — used by the frontend to measure round-trip latency.
func Pong(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"ok": true, "ts": time.Now().UnixMilli()})
}

func Index(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"service": "monitor-server",
		"status":  "ok",
		"routes": []string{
			"GET  /",
			"GET  /ping",
			"POST /auth/login",
			"POST /api/auth/refresh",
			"GET  /api/metrics",
			"GET  /api/services",
			"POST /api/ping",
		},
	})
}
