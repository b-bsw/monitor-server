package handlers

import (
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

var jwtSecretWS = []byte(os.Getenv("JWT_SECRET"))

const wsPushInterval = 3 * time.Second

type wsMessage struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

func WS(c *gin.Context) {
	tokenStr := c.Query("token")
	if tokenStr == "" {
		h := c.GetHeader("Authorization")
		tokenStr = strings.TrimPrefix(h, "Bearer ")
	}
	if tokenStr == "" {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "missing token"})
		return
	}

	if len(jwtSecretWS) == 0 {
		jwtSecretWS = []byte(os.Getenv("JWT_SECRET"))
	}

	tok, err := jwt.Parse(tokenStr, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return jwtSecretWS, nil
	})
	if err != nil || !tok.Valid {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid token"})
		return
	}

	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("ws upgrade error: %v", err)
		return
	}
	defer conn.Close()

	log.Printf("ws client connected: %s", c.ClientIP())

	var mu sync.Mutex
	write := func(msg wsMessage) bool {
		mu.Lock()
		defer mu.Unlock()
		return conn.WriteJSON(msg) == nil
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()

	// send immediately from cache (no blocking collect)
	if !write(wsMessage{Type: "metrics", Data: GetCachedMetrics()}) {
		return
	}
	if !write(wsMessage{Type: "services", Data: GetCachedServices()}) {
		return
	}

	metricsTick := time.NewTicker(wsPushInterval)
	servicesTick := time.NewTicker(servicesRefresh)
	defer metricsTick.Stop()
	defer servicesTick.Stop()

	for {
		select {
		case <-done:
			log.Printf("ws client disconnected: %s", c.ClientIP())
			return
		case <-metricsTick.C:
			if !write(wsMessage{Type: "metrics", Data: GetCachedMetrics()}) {
				return
			}
		case <-servicesTick.C:
			if !write(wsMessage{Type: "services", Data: GetCachedServices()}) {
				return
			}
		}
	}
}
