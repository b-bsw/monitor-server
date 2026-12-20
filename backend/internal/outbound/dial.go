// Package outbound checks destinations for user-configured HTTP services.
package outbound

import (
	"context"
	"errors"
	"net"
	"strings"
	"syscall"
)

func HostAllowed(host string, private bool) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return private
	}
	if strings.Contains(host, "%") {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return true
	}
	if ip.IsLoopback() {
		return private
	}
	if !ip.IsGlobalUnicast() {
		return false
	}
	if v := ip.To4(); v != nil && v[0] == 100 && v[1]&192 == 64 {
		return private
	}
	return private || !ip.IsPrivate()
}

// Check every address after DNS resolution, including retries.
func Dialer(private bool) *net.Dialer {
	return &net.Dialer{ControlContext: func(_ context.Context, _, address string, _ syscall.RawConn) error {
		host, _, err := net.SplitHostPort(address)
		if err != nil || !HostAllowed(host, private) {
			return errors.New("blocked destination address")
		}
		return nil
	}}
}
