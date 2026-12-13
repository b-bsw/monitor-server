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
	Clusters        []Cluster
	Agents          []Agent
	Expected        []string
	Certificates    []string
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

type Cluster struct {
	ID       string
	URL      string
	TokenEnv string `yaml:"token_env"`
	CA       string
}
type Agent struct {
	ID       string
	TokenEnv string `yaml:"token_env"`
}
