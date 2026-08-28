package handlers

import "testing"

func TestValidatePingHostRejectsLocalAddresses(t *testing.T) {
	t.Setenv("PING_ALLOW_PRIVATE", "false")
	for _, host := range []string{"127.0.0.1", "10.0.0.1", "::1"} {
		if _, err := validatePingHost(host); err == nil {
			t.Fatalf("validatePingHost(%q) succeeded, want rejection", host)
		}
	}
}

func TestValidatePingHostAllowsPublicAddress(t *testing.T) {
	t.Setenv("PING_ALLOW_PRIVATE", "false")
	if got, err := validatePingHost("8.8.8.8"); err != nil || got != "8.8.8.8" {
		t.Fatalf("validatePingHost() = %q, %v", got, err)
	}
}

func TestValidatePingHostRejectsPortAndURL(t *testing.T) {
	for _, host := range []string{"example.com:8080", "https://example.com", "example.com/path"} {
		if _, err := validatePingHost(host); err == nil {
			t.Fatalf("validatePingHost(%q) succeeded, want rejection", host)
		}
	}
}
