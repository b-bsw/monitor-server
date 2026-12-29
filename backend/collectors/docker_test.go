package collectors

import (
	"context"
	"io"
	"net"
	"net/http"
	"path/filepath"
	"testing"
)

func TestLocalContainers(t *testing.T) {
	for _, host := range []string{"", "tcp://localhost:2375", "unix://relative"} {
		t.Setenv("DOCKER_HOST", host)
		if LocalContainers(context.Background()) != nil {
			t.Fatal("unexpected Docker connection")
		}
	}
	path := filepath.Join(t.TempDir(), "d.sock")
	l, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	s := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.RequestURI != "/containers/json?all=1" {
			t.Error("unexpected request")
		}
		io.WriteString(w, `[{"Id":"abc","State":"running","Names":["/app"],"Ports":[{"PrivatePort":123},{"PrivatePort":80,"PublicPort":8080,"Type":"tcp"}]}]`)
	})}
	go s.Serve(l)
	defer s.Close()
	t.Setenv("DOCKER_HOST", "unix://"+path)
	containers := LocalContainers(context.Background())
	if len(containers) != 1 || containers[0].Name != "app" || !containers[0].Running || len(containers[0].Ports) != 1 || containers[0].Ports[0].HostPort != 8080 {
		t.Fatal(containers)
	}
}
