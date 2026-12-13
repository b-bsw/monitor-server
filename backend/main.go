package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"monitor-server/config"
	"monitor-server/handlers"
	"monitor-server/middleware"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func main() {
	// Make local `go run .` behave like Compose while preserving values that
	// were explicitly exported by the caller.
	_ = godotenv.Load(".env", "../.env")

	if err := middleware.ValidateJWTSecret(); err != nil {
		log.Fatal(err)
	}
	if err := config.Load(); err != nil {
		log.Fatalf("failed to load config: %v", err)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = config.C.Port
	}
	if port == "" {
		port = "8000"
	}

	if err := handlers.InitNotifications(); err != nil {
		log.Fatalf("failed to initialize notification settings: %v", err)
	}
	handlers.InitPasskey()

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.LoggerWithConfig(gin.LoggerConfig{SkipQueryString: true}), gin.Recovery())
	if err := r.SetTrustedProxies(nil); err != nil {
		log.Fatalf("failed to configure trusted proxies: %v", err)
	}

	corsConfig := cors.DefaultConfig()
	origins := middleware.AllowedOrigins()
	if len(origins) == 1 && origins[0] == "*" {
		corsConfig.AllowAllOrigins = true
		log.Print("warning: FRONTEND_ORIGIN=* permits browser requests from every origin")
	} else {
		corsConfig.AllowOrigins = origins
	}
	corsConfig.AllowHeaders = []string{"Origin", "Content-Type", "Authorization"}
	r.Use(cors.New(corsConfig))

	r.GET("/", handlers.Index)
	r.GET("/healthz", handlers.Healthz)
	r.GET("/readyz", handlers.Readyz)
	r.GET("/ping", handlers.Pong)
	authLimit := middleware.NewIPRateLimit(10, time.Minute)
	passkeyLimit := middleware.NewIPRateLimit(30, time.Minute)
	r.POST("/auth/login", authLimit, handlers.Login)
	r.GET("/passkey/available", handlers.PasskeyAvailable)
	r.POST("/passkey/login/begin", passkeyLimit, handlers.PasskeyLoginBegin)
	r.POST("/passkey/login/finish", passkeyLimit, handlers.PasskeyLoginFinish)

	protected := r.Group("/api")
	protected.Use(middleware.Auth())
	{
		protected.POST("/auth/refresh", handlers.Refresh)
		protected.GET("/metrics", handlers.GetMetrics)
		protected.GET("/services", handlers.GetServices)
		protected.POST("/docker/refresh", handlers.RefreshDocker)
		protected.GET("/notifications", handlers.GetNotifications)
		protected.PUT("/notifications", handlers.SaveNotifications)
		protected.POST("/notifications/test", middleware.NewIPRateLimit(3, time.Minute), handlers.TestNotification)
		protected.POST("/ping", handlers.PingHost)
		protected.POST("/passkey/register/begin", handlers.PasskeyRegisterBegin)
		protected.POST("/passkey/register/finish", handlers.PasskeyRegisterFinish)
		protected.GET("/passkey/list", handlers.PasskeyList)
		protected.DELETE("/passkey/:id", handlers.PasskeyDelete)
	}

	fleetCtx, stopFleet := context.WithCancel(context.Background())
	defer stopFleet()
	if err := handlers.StartFleet(fleetCtx, r, protected); err != nil {
		log.Fatal(err)
	}
	handlers.StartCache()
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go func() {
		log.Printf("monitor-server listening on :%s", port)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Printf("graceful shutdown failed: %v", err)
	}
}
