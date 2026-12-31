package handlers

import (
	"errors"

	"github.com/gin-gonic/gin"

	"monitor-server/notifications"
	"net/http"
	"sync"
	"time"
)

var notificationStore *notifications.Store

var delivery = struct {
	sync.RWMutex
	LastSuccess *time.Time
	LastError   string
}{}

func notificationView() gin.H {
	s, version := notificationStore.Snapshot()
	hasToken := s.Token != ""
	s.Token = ""
	delivery.RLock()
	defer delivery.RUnlock()
	return gin.H{"version": version, "settings": s, "has_token": hasToken, "last_success": delivery.LastSuccess, "last_error": delivery.LastError}
}
func GetNotifications(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.JSON(200, notificationView())
}
func SaveNotifications(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	var body struct {
		Version *uint64 `json:"version"`
		notifications.Settings
		Token *string `json:"token"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid notification settings"})
		return
	}
	if err := notificationStore.Save(body.Settings, body.Token, body.Version); err != nil {
		status := 400
		if errors.Is(err, notifications.ErrConflict) {
			status = 409
		} else if errors.Is(err, notifications.ErrPersist) {
			status = 500
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, notificationView())
}
func recordDelivery(err error) {
	delivery.Lock()
	defer delivery.Unlock()
	if err != nil {
		delivery.LastError = err.Error()
	} else {
		now := time.Now()
		delivery.LastSuccess = &now
		delivery.LastError = ""
	}
}
func TestNotification(c *gin.Context) {
	s, _ := notificationStore.Snapshot()
	if err := s.Validate(); err != nil {
		c.JSON(400, gin.H{"error": "save a valid ntfy destination first"})
		return
	}
	err := notifications.Publish(c.Request.Context(), s, "Monitor test notification", "Your server can send notifications to this topic. Resource alerts run even when the dashboard is closed.", true)
	recordDelivery(err)
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
