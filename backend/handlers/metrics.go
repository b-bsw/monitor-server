package handlers

import (
	"net/http"

	"monitor-server/collectors"

	"github.com/gin-gonic/gin"
)

func PingHost(c *gin.Context) {
	var body struct {
		Host string `json:"host"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Host == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "host is required"})
		return
	}
	result := collectors.PingMulti(body.Host, 5)
	c.JSON(http.StatusOK, result)
}

func GetMetrics(c *gin.Context) {
	c.JSON(http.StatusOK, GetCachedMetrics())
}

func GetServices(c *gin.Context) {
	c.JSON(http.StatusOK, GetCachedServices())
}

func KillProcess(c *gin.Context) {
	var body struct {
		PID   int32 `json:"pid" binding:"required"`
		Force bool  `json:"force"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "pid is required"})
		return
	}
	if err := collectors.KillProcess(body.PID, body.Force); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}
