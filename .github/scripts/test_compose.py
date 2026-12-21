import json
import os
from pathlib import Path
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[2]


def services(*files):
    command = ["docker", "compose", "--env-file", os.devnull]
    for file in files:
        command.extend(["-f", file])
    result = subprocess.check_output(
        [*command, "config", "--format", "json"],
        cwd=ROOT,
        env=dict(
            os.environ,
            PASSCODE="ci-only",
            JWT_SECRET="ci-only-not-a-real-deployment-key",
            FRONTEND_ORIGIN="http://localhost:3000",
            GHCR_OWNER="b-bsw",
            MONITOR_VERSION="latest",
        ),
    )
    return json.loads(result)["services"]


def storage(stack):
    return next(v for v in stack["backend"]["volumes"] if v["target"] == "/app/data")


class ComposeTest(unittest.TestCase):
    def test_production(self):
        for files in [(), ("backend/docker-compose.yml",)]:
            with self.subTest(files=files):
                prod = services(*files)
                self.assertEqual(set(prod), {"frontend", "backend", "docker-proxy"})
                tags = set()
                for name, service in prod.items():
                    image = "frontend" if name == "frontend" else "backend"
                    repository = f"ghcr.io/b-bsw/monitor-server-{image}"
                    repo, _, version = service["image"].partition(":")
                    self.assertEqual(repo, repository)
                    if files:  # Legacy deployment from backend/
                        self.assertEqual(version, "latest")
                    else:
                        self.assertRegex(version, r"^v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$")
                    tags.add(version.partition("@")[0])
                    self.assertNotIn("build", service)
                self.assertEqual(len(tags), 1)
                self.assertEqual(prod["docker-proxy"]["image"], prod["backend"]["image"])
                self.assertEqual(Path(storage(prod)["source"]).resolve(), (ROOT / "backend/data").resolve())

    def test_development(self):
        dev = services("docker-compose.dev.yml")
        self.assertEqual(set(dev), {"frontend", "backend", "docker-proxy"})
        for service in dev.values():
            self.assertIn("build", service)
        self.assertEqual(dev["frontend"]["build"]["dockerfile"], "Dockerfile.dev")
        self.assertEqual(storage(dev)["type"], "volume")

    def test_ram_overlay(self):
        prod = services("docker-compose.yml", "docker-compose.ram.yml")
        self.assertIn("/host/dmi-memory", [v["target"] for v in prod["backend"]["volumes"]])
