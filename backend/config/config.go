package config

import (
	"os"

	"gopkg.in/yaml.v3"
)

type HealthEndpoint struct {
	ID      int64             `yaml:"-"`
	Trusted bool              `yaml:"-"`
	Name    string            `yaml:"name"`
	URL     string            `yaml:"url"`
	Method  string            `yaml:"method"`
	Headers map[string]string `yaml:"headers"`
}

type Config struct {
	Port            string           `yaml:"port"`
	HealthEndpoints []HealthEndpoint `yaml:"health_endpoints"`
}

var C Config

func Load() error {
	data, err := os.ReadFile("config.yaml")
	if err != nil {
		C = Config{Port: "8000"}
		return nil
	}
	return yaml.Unmarshal(data, &C)
}
