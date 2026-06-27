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

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())

	frontendOrigin := os.Getenv("FRONTEND_ORIGIN")
	corsConfig := cors.DefaultConfig()
	if frontendOrigin != "" {
		corsConfig.AllowOrigins = []string{frontendOrigin}
	} else {
		corsConfig.AllowAllOrigins = true
	}
	corsConfig.AllowHeaders = []string{"Origin", "Content-Type", "Authorization"}
	r.Use(cors.New(corsConfig))

	r.GET("/", handlers.Index)
	r.GET("/ping", handlers.Pong)
	r.POST("/auth/login", handlers.Login)

	protected := r.Group("/api")
	protected.Use(middleware.Auth())
	{
		protected.POST("/auth/refresh", handlers.Refresh)
		protected.GET("/metrics", handlers.GetMetrics)
		protected.GET("/services", handlers.GetServices)
		protected.POST("/ping", handlers.PingHost)
	}

	log.Printf("monitor-server listening on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
