package collectors

import (
	"monitor-server/config"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthTargetPolicy(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" || r.Method != "HEAD" || r.Header.Get("X-Test") != "value" {
			t.Error("unexpected request")
		}
		http.Redirect(w, r, "/other", 302)
	}))
	defer srv.Close()
	endpoints := []config.HealthEndpoint{{ID: 4, URL: srv.URL, Method: "HEAD", Headers: map[string]string{"X-Test": "value"}}}
	t.Setenv("HEALTH_ALLOW_PRIVATE", "false")
	if CheckHealthEndpoints(endpoints)[0].Healthy {
		t.Fatal("dialed loopback")
	}
	t.Setenv("HEALTH_ALLOW_PRIVATE", "true")
	result := CheckHealthEndpoints(endpoints)[0]
	if result.ID != 4 || result.StatusCode != 302 || HealthHostAllowed("169.254.169.254") {
		t.Fatal(result)
	}
}
