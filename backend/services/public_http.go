// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"time"
)

// PublicHost resolves the complete address set before a connection is made.
// Callers must dial the returned IPs directly, keeping the URL host for TLS.
func PublicHost(ctx context.Context, host string) ([]net.IPAddr, error) {
	ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil || len(ips) == 0 {
		return nil, fmt.Errorf("alamat website belum dapat ditemukan")
	}
	for _, addr := range ips {
		ip := addr.IP
		if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
			return nil, fmt.Errorf("gunakan alamat website publik")
		}
	}
	return ips, nil
}

// PublicHTTPTransport keeps media downloads, webhook delivery and the crawler
// on the same network policy, including new connections after a redirect.
func PublicHTTPTransport(headerTimeout time.Duration) *http.Transport {
	transport := &http.Transport{ResponseHeaderTimeout: headerTimeout, TLSHandshakeTimeout: 8 * time.Second, IdleConnTimeout: 90 * time.Second}
	transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		ips, err := PublicHost(ctx, host)
		if err != nil {
			return nil, err
		}
		var lastErr error
		dialer := &net.Dialer{Timeout: 8 * time.Second}
		for _, addr := range ips {
			conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(addr.IP.String(), port))
			if dialErr == nil {
				return conn, nil
			}
			lastErr = dialErr
		}
		return nil, lastErr
	}
	return transport
}
