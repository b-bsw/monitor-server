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
                self.assertEqual(set(prod), {"frontend", "backend"})
                for name, service in prod.items():
                    image = "frontend" if name == "frontend" else "backend"
                    self.assertEqual(service["image"], f"ghcr.io/b-bsw/monitor-server-{image}:latest")
                    if not files:  # Root production stack
                        self.assertEqual(service["pull_policy"], "always")
                    self.assertNotIn("build", service)
                self.check_isolation(prod)
                self.assertEqual(Path(storage(prod)["source"]).resolve(), (ROOT / "backend/data").resolve())

    def test_development(self):
        dev = services("docker-compose.dev.yml")
        self.assertEqual(set(dev), {"frontend", "backend"})
        self.check_isolation(dev)
        for service in dev.values():
            self.assertIn("build", service)
        self.assertEqual(dev["frontend"]["build"]["dockerfile"], "Dockerfile.dev")
        self.assertEqual(storage(dev)["type"], "volume")

    def check_isolation(self, stack):
        backend = stack["backend"]
        self.assertNotIn("pid", backend)
        self.assertNotIn("cap_add", backend)
        self.assertNotIn("DOCKER_HOST", backend["environment"])
        self.assertEqual([v["target"] for v in backend["volumes"]], ["/app/data"])
        self.assertEqual(stack["frontend"]["depends_on"]["backend"]["condition"], "service_healthy")
