// watchdog must run outside the monitored host and its failure domain.
package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"monitor-server/notifications"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

type outage struct {
	failures, successes    int
	notified               bool
	lastAttempt, lastAlert time.Time
}

func (o *outage) observe(healthy bool, now time.Time) (bool, bool) {
	if healthy {
		o.failures = 0
		o.successes++
	} else {
		o.successes = 0
		o.failures++
	}
	if !o.lastAttempt.IsZero() && now.Sub(o.lastAttempt) < time.Minute {
		return false, false
	}
	if !healthy && o.failures >= 3 && (o.lastAlert.IsZero() || now.Sub(o.lastAlert) >= 30*time.Minute) {
		o.lastAttempt = now
		return true, false
	}
	if healthy && o.successes >= 2 && o.notified {
		o.lastAttempt = now
		return true, true
	}
	return false, false
}

func main() {
	target := os.Getenv("WATCHDOG_URL")
	u, err := url.Parse(target)
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
		log.Fatal("WATCHDOG_URL must be the monitored server's public /readyz URL")
	}
	s := notifications.Defaults()
	if base := os.Getenv("NTFY_BASE_URL"); base != "" {
		s.BaseURL = strings.TrimRight(base, "/")
	}
	s.Subscribe = os.Getenv("NTFY_TOPIC")
	s.Token = os.Getenv("NTFY_TOKEN")
	if err = s.Validate(); err != nil {
		log.Fatal(err)
	}
	name := os.Getenv("WATCHDOG_NAME")
	if name == "" {
		name = u.Hostname()
	}
	client := &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()
	state := outage{}
	log.Print("watchdog started: probing every 20 seconds; alert after 3 failures, recover after 2 successes")
	for {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
		res, err := client.Do(req)
		healthy := err == nil && res.StatusCode == http.StatusOK
		if res != nil {
			_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
			res.Body.Close()
		}
		if send, recovered := state.observe(healthy, time.Now()); send {
			title, message := "Server offline", fmt.Sprintf("%s is unreachable or not ready after 3 consecutive checks.", name)
			if recovered {
				title = "Server back online"
				message = fmt.Sprintf("%s passed 2 consecutive readiness checks.", name)
			}
			if err := notifications.Publish(ctx, s, title, message, recovered); err != nil {
				log.Printf("notification failed: %v", err)
			} else {
				state.notified = !recovered
				if !recovered {
					state.lastAlert = time.Now()
				} else {
					state.lastAlert = time.Time{}
				}
				log.Print(title)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
