package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"monitor-server/agent"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	endpoint := os.Getenv("MONITOR_URL") + "/api/agent/report"
	u, e := url.Parse(endpoint)
	token := os.Getenv("MONITOR_TOKEN")
	if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || len(token) < 32 {
		log.Fatal("set MONITOR_URL (HTTPS origin) and MONITOR_TOKEN (32+ characters)")
	}
	os.Unsetenv("MONITOR_TOKEN")
	client := http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var sampler agent.Sampler
	var probes agent.Probes
	probes.Start(ctx)
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		r := sampler.Sample()
		probes.Merge(&r)
		body, err := json.Marshal(r)
		if err != nil {
			log.Print(err)
		} else {
			req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(body))
			if err != nil {
				log.Fatal(err)
			}
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+token)
			response, err := client.Do(req)
			if err != nil {
				log.Print(err)
			} else {
				response.Body.Close()
				if response.StatusCode != 204 {
					log.Print(response.Status)
				}
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}
