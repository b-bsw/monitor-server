package handlers

import (
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"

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
	host, err := validatePingHost(body.Host)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	result := collectors.PingMulti(host, 5)
	c.JSON(http.StatusOK, result)
}

func validatePingHost(raw string) (string, error) {
	host := strings.TrimSpace(raw)
	if len(host) > 253 || strings.ContainsAny(host, "/\\?#@") {
		return "", fmt.Errorf("invalid host")
	}
	if parsedHost, port, err := net.SplitHostPort(host); err == nil || port != "" {
		_ = parsedHost
		return "", fmt.Errorf("host must not include a port")
	}
	addresses, err := net.LookupIP(host)
	if err != nil || len(addresses) == 0 {
		return "", fmt.Errorf("host could not be resolved")
	}
	if os.Getenv("PING_ALLOW_PRIVATE") != "true" {
		for _, ip := range addresses {
			if ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsUnspecified() || ip.IsMulticast() {
				return "", fmt.Errorf("private or local addresses are not allowed")
			}
		}
	}
	return host, nil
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

func RefreshDocker(c *gin.Context) {
	containers, revision, err := refreshDockerCache()
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Failed to refresh Docker: " + err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"containers": containers, "docker_revision": revision})
}
