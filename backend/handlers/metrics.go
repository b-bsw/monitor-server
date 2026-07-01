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
