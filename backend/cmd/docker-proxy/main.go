// A local socket for the backend's Docker inventory collector.
package main

import (
	"context"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"regexp"
	"time"
)

var inventory = regexp.MustCompile(`^(/v[0-9]+\.[0-9]+)?/containers/json$`)

func allowed(method, path string) bool {
	return (path == "/_ping" && (method == "GET" || method == "HEAD")) || method == "GET" && inventory.MatchString(path)
}
func main() {
	const path = "/run/monitor/docker.sock"
	if st, e := os.Lstat(path); e == nil && st.Mode()&os.ModeSocket != 0 {
		if e = os.Remove(path); e != nil {
			log.Fatal(e)
		}
	}
	l, e := net.Listen("unix", path)
	if e != nil {
		log.Fatal(e)
	}
	if e = os.Chmod(path, 0600); e != nil {
		log.Fatal(e)
	}
	client := http.Client{Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", "/var/run/docker.sock")
	}}, Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	srv := http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !allowed(r.Method, r.URL.Path) {
			w.WriteHeader(403)
			return
		}
		target := "http://docker" + r.URL.Path
		if inventory.MatchString(r.URL.Path) {
			target += "?all=1"
		}
		req, err := http.NewRequestWithContext(r.Context(), r.Method, target, nil)
		if err != nil {
			w.WriteHeader(400)
			return
		}
		res, err := client.Do(req)
		if err != nil {
			w.WriteHeader(502)
			return
		}
		defer res.Body.Close()
		for _, k := range []string{"API-Version", "Content-Type", "OSType"} {
			w.Header().Set(k, res.Header.Get(k))
		}
		w.WriteHeader(res.StatusCode)
		io.Copy(w, res.Body)
	})}
	log.Fatal(srv.Serve(l))
}
