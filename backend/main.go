package main

import (
	"log"
	"os"

	"monitor-server/config"
	"monitor-server/handlers"
	"monitor-server/middleware"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

func main() {
	if err := config.Load(); err != nil {
		log.Fatalf("failed to load config: %v", err)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = config.C.Port
	}
	if port == "" {
		port = "8080"
	}

	handlers.StartCache()
	handlers.InitPasskey()

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())

	corsConfig := cors.DefaultConfig()
	corsConfig.AllowAllOrigins = true
	corsConfig.AllowHeaders = []string{"Origin", "Content-Type", "Authorization"}
	r.Use(cors.New(corsConfig))

	r.GET("/", handlers.Index)
	r.GET("/ping", handlers.Pong)
	r.POST("/auth/login", handlers.Login)
	r.GET("/ws", handlers.WS)
	r.GET("/passkey/available", handlers.PasskeyAvailable)
	r.POST("/passkey/login/begin", handlers.PasskeyLoginBegin)
	r.POST("/passkey/login/finish", handlers.PasskeyLoginFinish)

	protected := r.Group("/api")
	protected.Use(middleware.Auth())
	{
		protected.POST("/auth/refresh", handlers.Refresh)
		protected.GET("/metrics", handlers.GetMetrics)
		protected.GET("/services", handlers.GetServices)
		protected.POST("/ping", handlers.PingHost)
		protected.POST("/process/kill", handlers.KillProcess)
		protected.POST("/passkey/register/begin", handlers.PasskeyRegisterBegin)
		protected.POST("/passkey/register/finish", handlers.PasskeyRegisterFinish)
		protected.GET("/passkey/list", handlers.PasskeyList)
		protected.DELETE("/passkey/:id", handlers.PasskeyDelete)
	}

	log.Printf("monitor-server listening on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
