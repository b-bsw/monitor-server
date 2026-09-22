package notifications

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// Publish never follows redirects or exposes remote response bodies / credentials in errors.
func Publish(ctx context.Context, s Settings, title, message string, recovery bool) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(s.BaseURL, "/")+"/"+s.Subscribe, strings.NewReader(message))
	if err != nil {
		return fmt.Errorf("invalid ntfy destination")
	}
	req.Header.Set("Content-Type", "text/plain; charset=utf-8")
	req.Header.Set("Title", title)
	req.Header.Set("Priority", "4")
	req.Header.Set("Tags", "warning")
	if recovery {
		req.Header.Set("Priority", "3")
		req.Header.Set("Tags", "white_check_mark")
	}
	if s.Token != "" {
		req.Header.Set("Authorization", "Bearer "+s.Token)
	}
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("ntfy unreachable or request timed out")
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("ntfy returned HTTP %d", res.StatusCode)
	}
	return nil
}
