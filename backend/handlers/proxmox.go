package handlers

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"monitor-server/config"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type pveClient struct {
	id, base, token string
	http            *http.Client
}
type resource struct {
	Shared                                                                 json.RawMessage `json:",omitempty"`
	PluginType                                                             string          `json:",omitempty"`
	Type, Name, Node, Status, Storage                                      string
	VMID                                                                   int
	CPU                                                                    *float64
	MaxCPU                                                                 float64
	Mem, MaxMem, Disk, MaxDisk, DiskRead, DiskWrite, NetIn, NetOut, Uptime uint64
	Template                                                               int
}
type clusterView struct {
	Updated int64
	Error   string
	Storage []resource
	Details map[string]any
}

func newPVE(c config.Cluster) (*pveClient, error) {
	u, err := url.Parse(c.URL)
	token := os.Getenv(c.TokenEnv)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || token == "" {
		return nil, fmt.Errorf("invalid URL or missing token for %s", c.ID)
	}
	tlsConfig := &tls.Config{MinVersion: tls.VersionTLS12}
	if c.CA != "" {
		b, e := os.ReadFile(c.CA)
		if e != nil {
			return nil, e
		}
		tlsConfig.RootCAs = x509.NewCertPool()
		if !tlsConfig.RootCAs.AppendCertsFromPEM(b) {
			return nil, fmt.Errorf("invalid CA for %s", c.ID)
		}
	}
	return &pveClient{c.ID, strings.TrimRight(c.URL, "/") + "/api2/json/", token, &http.Client{Transport: &http.Transport{TLSClientConfig: tlsConfig}, Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func (p *pveClient) get(ctx context.Context, path string, dst any) error {
	req, e := http.NewRequestWithContext(ctx, "GET", p.base+path, nil)
	if e != nil {
		return e
	}
	req.Header.Set("Authorization", "PVEAPIToken="+p.token)
	res, e := p.http.Do(req)
	if e != nil {
		return fmt.Errorf("unavailable (check TLS and connectivity)")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("HTTP %d", res.StatusCode)
	}
	var envelope struct{ Data json.RawMessage }
	if json.NewDecoder(io.LimitReader(res.Body, 16<<20)).Decode(&envelope) != nil || len(envelope.Data) == 0 || string(envelope.Data) == "null" || json.Unmarshal(envelope.Data, dst) != nil {
		return fmt.Errorf("invalid response")
	}
	return nil
}
func (f *fleet) poll(ctx context.Context, p *pveClient) {
	go func() {
		tick := time.NewTicker(time.Minute)
		defer tick.Stop()
		for {
			details := map[string]any{}
			for _, path := range []string{"cluster/status", "cluster/ha/status/current", "cluster/replication", "cluster/ceph/status", "cluster/backup", "cluster/tasks"} {
				var data any
				if e := p.get(ctx, path, &data); e != nil {
					data = e.Error()
				}
				details[path] = data
			}
			f.mu.Lock()
			v := f.clusters[p.id]
			v.Details = details
			f.clusters[p.id] = v
			f.mu.Unlock()
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
		}
	}()
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		var rows []resource
		err := p.get(ctx, "cluster/resources", &rows)
		if err == nil {
			err = f.apply(p.id, rows)
		}
		if err != nil {
			f.mu.Lock()
			v := f.clusters[p.id]
			v.Error = err.Error()
			f.clusters[p.id] = v
			f.mu.Unlock()
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// Only reconcile a complete inventory. A failed poll never implies deletion.
func (f *fleet) apply(cluster string, rows []resource) error {
	nodes := map[string]machine{}
	storage := []resource{}
	now := time.Now().Unix()
	hasHost := false
	for _, r := range rows {
		id := cluster + "." + r.Type + "."
		switch r.Type {
		case "node":
			if !validID.MatchString(r.Node) {
				return fmt.Errorf("invalid node")
			}
			id += r.Node
			r.Name = r.Node
			hasHost = true
		case "qemu", "lxc":
			if r.VMID <= 0 {
				return fmt.Errorf("invalid VMID")
			}
			id += fmt.Sprint(r.VMID)
		case "storage":
			storage = append(storage, r)
			continue
		default:
			continue
		}
		if r.Name == "" {
			r.Name = id
		}
		nodes[id] = machine{ID: id, Name: r.Name, Cluster: cluster, Parent: r.Node, Kind: r.Type, Status: r.Status, Updated: now, Resource: &r}
	}
	if !hasHost {
		return fmt.Errorf("no visible nodes")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	// A routine metrics refresh does not need to rewrite the inventory.
	unchanged := true
	for id, n := range nodes {
		old, ok := f.nodes[id]
		if !ok {
			unchanged = false
			break
		}
		n.Key, n.Report, n.Seen = old.Key, old.Report, old.Seen
		nodes[id] = n
	}
	for id, n := range f.nodes {
		if n.Cluster == cluster {
			if _, ok := nodes[id]; !ok {
				unchanged = false
				break
			}
		}
	}
	if unchanged {
		for id, n := range nodes {
			f.nodes[id] = n
		}
		f.clusters[cluster] = clusterView{Updated: now, Storage: storage, Details: f.clusters[cluster].Details}
		return nil
	}
	tx, e := f.h.db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if _, e = tx.Exec("UPDATE inventory SET active=2 WHERE id GLOB ? AND active=1", cluster+".*"); e != nil {
		return e
	}
	for id, n := range nodes {
		var gen int
		if e = tx.QueryRow(`INSERT INTO inventory VALUES(?,1,1) ON CONFLICT(id) DO UPDATE SET generation=generation+(active=0),active=1 RETURNING generation`, id).Scan(&gen); e != nil {
			return e
		}
		n.Key = fmt.Sprintf("%s:%d", id, gen)
		old := f.nodes[id]
		n.Report = old.Report
		n.Seen = old.Seen
		nodes[id] = n
	}
	if _, e = tx.Exec("UPDATE inventory SET active=0 WHERE active=2"); e != nil {
		return e
	}
	if e = tx.Commit(); e != nil {
		return e
	}
	for id, n := range f.nodes {
		if n.Cluster == cluster {
			delete(f.nodes, id)
		}
	}
	for id, n := range nodes {
		f.nodes[id] = n
	}
	f.clusters[cluster] = clusterView{Updated: now, Storage: storage, Details: f.clusters[cluster].Details}
	return nil
}
