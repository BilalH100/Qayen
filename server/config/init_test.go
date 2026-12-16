package config

import (
	"os"
	"testing"
)

func TestLoadUsesPlatformEnvironmentWithoutDotEnvFile(t *testing.T) {
	workingDirectory, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(workingDirectory); err != nil {
			t.Errorf("restore working directory: %v", err)
		}
	})

	t.Setenv("DB_URL", "postgres://example/db")
	t.Setenv("PORT", "10000")
	t.Setenv("QAYEN_ENABLE_APPROXIMATE_ALERTS", "false")

	config, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if config.DbUrl != "postgres://example/db" {
		t.Errorf("DbUrl = %q, want environment value", config.DbUrl)
	}
	if config.Port != ":10000" {
		t.Errorf("Port = %q, want %q", config.Port, ":10000")
	}
}

func TestNormalizePort(t *testing.T) {
	tests := []struct {
		name string
		port string
		want string
	}{
		{name: "empty uses local default", want: ":4000"},
		{name: "numeric host port", port: "10000", want: ":10000"},
		{name: "colon-prefixed local port", port: ":4000", want: ":4000"},
		{name: "address with host", port: "0.0.0.0:10000", want: "0.0.0.0:10000"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := normalizePort(test.port); got != test.want {
				t.Errorf("normalizePort(%q) = %q, want %q", test.port, got, test.want)
			}
		})
	}
}
