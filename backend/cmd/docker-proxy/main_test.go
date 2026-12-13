package main

import "testing"

func TestReadOnly(t *testing.T) {
	for _, path := range []string{"/containers/json", "/v1.47/containers/json", "/_ping"} {
		if !allowed("GET", path) || allowed("POST", path) {
			t.Fatal(path)
		}
	}
	for _, path := range []string{"/containers/abc/json", "/containers/json/../exec", "/v1.47/containers/create", "/events", "/images/json"} {
		if allowed("GET", path) {
			t.Fatal(path)
		}
	}
}
