package beszel

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func fixtureJSON() string {
	return fmt.Sprintf(`{"generated_at":%q,"stale_after_seconds":150,"systems":[{"id":"a","name":"one"}]}`, time.Now().UTC().Format(time.RFC3339Nano))
}

func TestStreamFrames(t *testing.T) {
	c := newClient()
	c.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != streamPath || r.Header.Get("Authorization") != "Bearer x" || r.Header.Get("Accept") != "text/event-stream" {
			t.Fatal("invalid SSE request")
		}
		input := ": heartbeat\r\n\r\nevent: snapshot\r\ndata: " + strings.Replace(fixtureJSON(), ",", ",\r\ndata: ", 1) + "\r\n\r\nevent: error\ndata: secret\n\n"
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"text/event-stream; charset=utf-8"}}, Body: io.NopCloser(strings.NewReader(input))}, nil
	})
	count := 0
	err := c.stream(context.Background(), config{URL: "https://example.com", Token: "x"}, func(s Snapshot) {
		count++
		if s.TTL != 3 || len(s.Systems) != 1 {
			t.Fatal(s)
		}
	})
	if count != 1 || err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatal(count, err)
	}
}

func TestIndependentLimits(t *testing.T) {
	c := newClient()
	now := time.Now()
	for range 12 {
		if !c.reserve(now, streamPath, false) {
			t.Fatal("early limit")
		}
	}
	if c.reserve(now, streamPath, false) || !c.reserve(now, snapshotPath, true) || !c.reserve(now, livePath, false) {
		t.Fatal("shared budget")
	}
	c.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 429, Header: http.Header{"Retry-After": {"20"}}, Body: http.NoBody}, nil
	})
	_, _ = c.readJSON(context.Background(), config{URL: "https://example.com"}, livePath, false)
	if c.reserve(now.Add(time.Second), livePath, false) || !c.reserve(now, snapshotPath, false) {
		t.Fatal("retry scope")
	}
}

func TestSharedLiveFallback(t *testing.T) {
	service := &Service{client: newClient(), cfg: config{URL: "https://example.com"}, view: View{Enabled: true}}
	var stream, poll, snapshot atomic.Int32
	service.client.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		switch r.URL.Path {
		case streamPath:
			stream.Add(1)
			return &http.Response{StatusCode: 503, Body: http.NoBody}, nil
		case livePath:
			poll.Add(1)
		case snapshotPath:
			snapshot.Add(1)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(fixtureJSON()))}, nil
	})
	ctx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
	defer cancel()
	done := make(chan struct{})
	go func() { service.Run(ctx, func(View) {}); close(done) }()
	for ctx.Err() == nil && service.Read().LiveSource != "live" {
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	<-done
	for range 50 {
		if service.Read().LiveSource != "live" {
			t.Fatal("HTTP fallback missing")
		}
	}
	if stream.Load() != 1 || poll.Load() != 1 || snapshot.Load() != 1 {
		t.Fatal("unexpected request counts")
	}
}

func TestStreamRecoveryWins(t *testing.T) {
	now := time.Now()
	var v View
	snap := Snapshot{Generated: now, TTL: 3}
	v.apply(update{path: streamPath, data: snap}, now)
	if v.apply(update{path: livePath, data: snap}, now) || v.Source(now) != "stream" || v.Source(now.Add(4*time.Second)) != "stale" {
		t.Fatal("late poll replaced recovered stream")
	}
}

// Use actual chunked TLS responses so a buffered body or forgotten request
// cancellation cannot pass as a working shared stream.
func TestStreamReconnectAndShutdown(t *testing.T) {
	var openings, active, polls atomic.Int32
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer demo" {
			http.Error(w, "unauthorized", 401)
			return
		}
		if r.URL.Path != streamPath {
			if r.URL.Path == livePath {
				polls.Add(1)
			}
			fmt.Fprint(w, fixtureJSON())
			return
		}
		if active.Add(1) != 1 {
			t.Error("overlapping streams")
		}
		defer active.Add(-1)
		attempt := openings.Add(1)
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprintf(w, "event: snapshot\ndata: %s\n\n", fixtureJSON())
		w.(http.Flusher).Flush()
		if attempt == 1 {
			fmt.Fprint(w, "event: error\ndata: {}\n\n")
			return
		}
		select {
		case <-r.Context().Done():
		case <-ctx.Done():
		}
	}))
	defer server.Close()
	defer cancel()
	c := newClient()
	c.http = server.Client()
	s := &Service{client: c, cfg: config{URL: server.URL, Token: "demo"}, view: View{Enabled: true}, wake: make(chan struct{}, 1)}
	ended := make(chan struct{})
	go func() { s.Run(ctx, func(View) {}); close(ended) }()
	for ctx.Err() == nil {
		v := s.Read()
		if openings.Load() >= 2 && v.LiveSource == "stream" && v.StreamError == "" && polls.Load() > 0 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if ctx.Err() != nil {
		t.Fatal("stream did not recover", s.Read())
	}
	for range 100 {
		if s.Read().LiveSource != "stream" {
			t.Fatal("stream not shared")
		}
	}
	s.mu.Lock()
	s.view = View{}
	s.wake <- struct{}{}
	s.mu.Unlock()
	for active.Load() != 0 && ctx.Err() == nil {
		time.Sleep(10 * time.Millisecond)
	}
	if ctx.Err() != nil || openings.Load() != 2 {
		t.Fatal("stream did not close promptly when disabled")
	}
	cancel()
	<-ended
}
