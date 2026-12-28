package config

import (
	"strings"
	"testing"
)

func TestSecureCookiesConfiguration(t *testing.T) {
	t.Setenv("FLIGHT_ADMIN_PASSWORD", "password")
	t.Setenv("FLIGHT_MASTER_KEY", "a-master-key-that-is-long-enough")
	for _, test := range []struct {
		value   string
		want    bool
		invalid bool
	}{{"", false, false}, {"true", true, false}, {"false", false, false}, {"invalid", false, true}} {
		t.Run(test.value, func(t *testing.T) {
			t.Setenv("FLIGHT_SECURE_COOKIES", test.value)
			cfg, err := Load()
			if (err != nil) != test.invalid || cfg.SecureCookies != test.want {
				t.Fatalf("Load() secure=%v, error=%v", cfg.SecureCookies, err)
			}
		})
	}
}

func TestMCPTokenConfiguration(t *testing.T) {
	t.Setenv("FLIGHT_ADMIN_PASSWORD", "password")
	t.Setenv("FLIGHT_MASTER_KEY", "a-master-key-that-is-long-enough")
	for _, test := range []struct {
		name, value string
		invalid     bool
	}{
		{"unset", "", false},
		{"too short", strings.Repeat("k", 31), true},
		{"long enough", strings.Repeat("k", 32), false},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("FLIGHT_MCP_TOKEN", test.value)
			cfg, err := Load()
			if test.invalid {
				if err == nil || !strings.Contains(err.Error(), "FLIGHT_MCP_TOKEN") || strings.Contains(err.Error(), test.value) {
					t.Fatalf("error must name the variable and not the value: %v", err)
				}
				return
			}
			if err != nil || cfg.MCPToken != test.value {
				t.Fatalf("Load() token length = %d, error = %v", len(cfg.MCPToken), err)
			}
		})
	}
}
