package beszel

import (
	"bufio"
	"context"
	"errors"
	"io"
	"strings"
	"time"
)

// Keep the response bounded per event, including multi-line SSE data. Only
// complete snapshot events can replace the shared view.
func (c *client) stream(ctx context.Context, cfg config, receive func(Snapshot)) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	idle := time.AfterFunc(12*time.Second, cancel)
	defer idle.Stop()
	body, err := c.get(ctx, cfg, streamPath, false)
	if err != nil {
		return err
	}
	defer body.Close()
	lines := bufio.NewScanner(body)
	lines.Buffer(make([]byte, 64<<10), maxPayload)
	event := ""
	var data []byte
	for lines.Scan() {
		line := lines.Text()
		if line != "" {
			key, value, _ := strings.Cut(line, ":")
			value = strings.TrimPrefix(value, " ")
			switch key {
			case "event":
				event = value
			case "data":
				if len(data)+len(value)+1 > maxPayload {
					return errors.New("Beszel event too large")
				}
				data = append(data, value...)
				data = append(data, '\n')
			}
			continue
		}
		switch event {
		case "error":
			return errors.New("Beszel live data unavailable")
		case "snapshot":
			snap, err := decodeSnapshot(data, true)
			if err != nil {
				return err
			}
			idle.Reset(5 * time.Second)
			receive(snap)
		}
		event = ""
		data = data[:0]
	}
	if ctx.Err() != nil {
		return errors.New("Beszel stream timed out")
	}
	if lines.Err() != nil {
		return errors.New("Cannot read Beszel stream")
	}
	return io.EOF
}

type update struct {
	path string
	data Snapshot
	err  error
}

func (c *client) watch(ctx context.Context, cfg config, send func(update)) {
	delay := 3 * time.Second
	for ctx.Err() == nil {
		err := c.stream(ctx, cfg, func(s Snapshot) {
			delay = 3 * time.Second
			send(update{path: streamPath, data: s})
		})
		send(update{path: streamPath, err: err})
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
			delay = min(60*time.Second, delay*2)
		}
	}
}
