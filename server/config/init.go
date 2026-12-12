package config

import (
	"errors"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	DbUrl                 string
	Port                  string
	ApproximateTestAlerts bool
}

func Load() (*Config, error) {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	return &Config{
		DbUrl:                 os.Getenv("DB_URL"),
		Port:                  normalizePort(os.Getenv("PORT")),
		ApproximateTestAlerts: os.Getenv("QAYEN_ENABLE_APPROXIMATE_ALERTS") == "true",
	}, nil
}

func normalizePort(port string) string {
	port = strings.TrimSpace(port)
	if port == "" {
		return ":4000"
	}
	if !strings.Contains(port, ":") {
		return ":" + port
	}
	return port
}
