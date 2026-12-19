package power

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

const origin = "https://api-tuya.b-bsw.com"

type client struct {
	http *http.Client
	slot chan struct{}
}

func newClient() *client {
	return &client{
		http: &http.Client{
			Timeout:       3 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		slot: make(chan struct{}, 1),
	}
}

type device struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type reading struct {
	Raw   float64 `json:"raw"`
	Watts float64 `json:"watts"`
}

// Test requests share the poller's slot. Only the two read endpoints are used.
func (t *client) get(ctx context.Context, key, path string) (map[string]json.RawMessage, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	select {
	case t.slot <- struct{}{}:
		defer func() { <-t.slot }()
	case <-ctx.Done():
		return nil, errors.New("Tuya is busy. Try again.")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, origin+path, nil)
	if err != nil {
		return nil, errors.New("Invalid Tuya request.")
	}
	req.Header.Set("Authorization", "Bearer "+key)
	resp, err := t.http.Do(req)
	if err != nil {
		return nil, errors.New("Tuya API unreachable.")
	}
	defer resp.Body.Close()
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return nil, errors.New("Tuya rejected the access key.")
	}
	if resp.StatusCode != 200 {
		return nil, errors.New("Tuya API unavailable.")
	}
	const limit = 2 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	var payload map[string]json.RawMessage
	if err != nil || len(data) > limit || json.Unmarshal(data, &payload) != nil || payload == nil {
		return nil, errors.New("Invalid Tuya response.")
	}
	// TinyTuya can return an error in a successful HTTP response. Never forward its body.
	for k := range payload {
		if strings.EqualFold(k, "error") || strings.EqualFold(k, "err") {
			return nil, errors.New("Tuya reported an error. Check the device connection.")
		}
	}
	return payload, nil
}

func (t *client) devices(ctx context.Context, key string) ([]device, error) {
	data, err := t.get(ctx, key, "/devices")
	if err != nil {
		return nil, err
	}
	list := make([]device, 0, len(data))
	for id, row := range data {
		var d device
		if json.Unmarshal(row, &d) != nil {
			continue
		}
		if d.ID == "" {
			d.ID = id
		}
		if !deviceID.MatchString(d.ID) {
			continue
		}
		if d.Name == "" {
			d.Name = d.ID
		}
		list = append(list, d)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Name < list[j].Name })
	return list, nil
}

func (t *client) read(ctx context.Context, c config) (reading, error) {
	if !deviceID.MatchString(c.Device) || c.Divisor <= 0 {
		return reading{}, errors.New("Choose a plug and a positive divisor.")
	}
	data, err := t.get(ctx, c.key, "/status/"+c.Device)
	if err != nil {
		return reading{}, err
	}
	// Other DPS fields may contain booleans or objects. Decode only the selected number.
	var fields map[string]json.RawMessage
	if json.Unmarshal(data["dps"], &fields) != nil {
		return reading{}, errors.New("Missing Tuya DPS data.")
	}
	var value *float64
	if json.Unmarshal(fields[strconv.Itoa(c.DPS)], &value) != nil || value == nil || *value < 0 || *value/c.Divisor > 1e9 {
		return reading{}, errors.New("Invalid power reading. Check the DPS and divisor.")
	}
	return reading{Raw: *value, Watts: *value / c.Divisor}, nil
}
