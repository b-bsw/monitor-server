package handlers

import (
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"monitor-server/middleware"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return middleware.IsOriginAllowed(r.Header.Get("Origin"))
	},
}

const wsPushInterval = 1 * time.Second

const (
	wsWriteWait  = 10 * time.Second
	wsPongWait   = 60 * time.Second
	wsPingPeriod = 30 * time.Second
)

type wsMessage struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

func (f *fleet) WS(c *gin.Context) {
	tokenStr := c.Query("token")
	if tokenStr == "" {
		h := c.GetHeader("Authorization")
		tokenStr = strings.TrimPrefix(h, "Bearer ")
	}
	if tokenStr == "" {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "missing token"})
		return
	}

	jwtSecretWS := []byte(os.Getenv("JWT_SECRET"))
	if len(jwtSecretWS) < 32 {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "authentication is not configured"})
		return
	}

	tok, err := jwt.Parse(tokenStr, func(t *jwt.Token) (interface{}, error) {
		if t.Method != jwt.SigningMethodHS256 {
			return nil, jwt.ErrSignatureInvalid
		}
		return jwtSecretWS, nil
	})
	if err != nil || !tok.Valid {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid token"})
		return
	}

	expiry, err := tok.Claims.GetExpirationTime()
	if err != nil || expiry == nil {
		c.AbortWithStatus(401)
		return
	}
	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("ws upgrade error: %v", err)
		return
	}
	defer conn.Close()
	expire := time.AfterFunc(time.Until(expiry.Time), func() { conn.Close() })
	defer expire.Stop()
	conn.SetReadLimit(1024)
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	log.Printf("ws client connected: %s", c.ClientIP())

	var mu sync.Mutex
	write := func(msg wsMessage) bool {
		mu.Lock()
		defer mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
		return conn.WriteJSON(msg) == nil
	}
	ping := func() bool {
		mu.Lock()
		defer mu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
		return conn.WriteMessage(websocket.PingMessage, nil) == nil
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

	if view := c.Query("view"); view != "" {
		if view != "overview" && view != "node" {
			return
		}
		id := c.Query("id")
		tick := time.NewTicker(servicesRefresh)
		defer tick.Stop()
		keepalive := time.NewTicker(wsPingPeriod)
		defer keepalive.Stop()
		for {
			nodes, clusters, alerts, dbErr := f.snapshot()
			var payload any
			if view == "overview" {
				for i := range nodes {
					nodes[i].Report = nil
				}
				payload = gin.H{"nodes": nodes, "clusters": clusters, "alerts": alerts, "error": dbErr}
			} else {
				for _, n := range nodes {
					if n.ID == id {
						payload = n
						break
					}
				}
			}
			if payload == nil || !write(wsMessage{Type: view, Data: payload}) {
				return
			}
			select {
			case <-done:
				return
			case <-tick.C:
			case <-keepalive.C:
				if !ping() {
					return
				}
			}
		}
	}

	// send immediately from cache (no blocking collect)
	if !write(wsMessage{Type: "metrics", Data: GetCachedMetrics()}) {
		return
	}
	if !write(wsMessage{Type: "services", Data: GetCachedServices()}) {
		return
	}

	metricsTick := time.NewTicker(wsPushInterval)
	servicesTick := time.NewTicker(servicesRefresh)
	pingTick := time.NewTicker(wsPingPeriod)
	defer metricsTick.Stop()
	defer servicesTick.Stop()
	defer pingTick.Stop()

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
		case <-pingTick.C:
			if !ping() {
				return
			}
		}
	}
}
