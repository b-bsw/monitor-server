package beszel

import (
	"context"
	"fmt"
	"io"
	"net/http"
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
