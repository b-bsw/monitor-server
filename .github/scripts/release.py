"""Publish a verified pair of GHCR indexes and a matching GitHub release."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

SEMVER = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
DIST = Path("dist")
ASSETS = ("monitor-agent-linux-amd64", "monitor-agent-linux-arm64", "SHA256SUMS")


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path, *args):
    return json.loads(run("gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}", *args))


def listings(resource):
    pages = api(resource + "?per_page=100", "--paginate", "--slurp")
    return [item for page in pages for item in page]


def current():
    return api("git/ref/heads/main")["object"]["sha"] == os.environ["GITHUB_SHA"]


def version(sha, tags, releases):
    versions = []
    for tag in tags:
        match = SEMVER.fullmatch(tag["name"])
        if match:
            versions.append(tuple(map(int, match.groups())))
    for release in releases:
        if (not release["draft"] and SEMVER.fullmatch(release["tag_name"])
                and (release["target_commitish"] == sha or f"<!-- monitor-server {sha} -->" in (release.get("body") or ""))):
            return None
    if not versions:
        return "v0.1.0"
    major, minor, patch = max(versions)
    return f"v{major}.{minor}.{patch + 1}"


def digest(ref):
    result = subprocess.run(["docker", "buildx", "imagetools", "inspect", ref,
                             "--format", "{{.Manifest.Digest}}"], capture_output=True, text=True)
    if result.returncode:
        if "not found" in result.stderr.lower() or "manifest unknown" in result.stderr.lower():
            return None
        raise RuntimeError(result.stderr)
    value = result.stdout.strip()
    if not re.fullmatch("sha256:[0-9a-f]{64}", value):
        raise RuntimeError(f"Invalid index digest for {ref}")
    return value


def tag_image(image, source, tag):
    ref = f"{image}:{tag}"
    run("docker", "buildx", "imagetools", "create", "--tag", ref, f"{image}@{source}")
    if digest(ref) != source:
        raise RuntimeError(f"Digest mismatch for {ref}")


def promote(images, publish):
    previous = {img: digest(img + ":latest") for img in images}
    changed = []
    try:
        for img, new in images.items():
            changed.append(img)
            tag_image(img, new, "latest")
        publish()
    except Exception:
        for img in reversed(changed):
            old = previous[img]
            if not old:
                print(f"::warning::No previous latest for {img}. Check its initial tag before use.")
                continue
            try:
                tag_image(img, old, "latest")
            except Exception as error:
                print(f"::error::Restore {img}:latest to {old} manually. {error}")
        raise


def draft(tag, sha, images, releases):
    marker = f"<!-- monitor-server {sha} -->"
    existing = next((r for r in releases if r["tag_name"] == tag), None)
    if existing and (not existing["draft"] or marker not in (existing["body"] or "")):
        # Do not overwrite an unrelated draft or an existing release.
        raise RuntimeError(f"Release {tag} already reserved. Review GitHub drafts.")
    generated = api("releases/generate-notes", "-f", f"tag_name={tag}", "-f", f"target_commitish={sha}")
    body = [marker, generated["body"], "## Docker images (linux/amd64, linux/arm64)", "```sh"]
    for image, value in images.items():
        body.append(f"docker pull {image}:{tag}  # {value}")
    body += ["```", "## Linux agent", "Choose amd64 or arm64 for your machine.", "```sh",
             "arch=amd64", f"gh release download {tag} -R {os.environ['GITHUB_REPOSITORY']} "
             '-p "monitor-agent-linux-$arch" -p SHA256SUMS',
             'grep "  monitor-agent-linux-$arch$" SHA256SUMS | sha256sum -c -',
             'chmod +x "monitor-agent-linux-$arch"', "```"]
    path = f"releases/{existing['id']}" if existing else "releases"
    release = api(path, "-X", "PATCH" if existing else "POST", "-f", f"tag_name={tag}",
                  "-f", f"name={tag}", "-f", f"target_commitish={sha}", "-F", "draft=true",
                  "-f", "body=" + "\n".join(body))
    return release["id"]


def verify_assets(assets):
    uploaded = {a["name"]: a for a in assets}
    for name in ASSETS:
        asset = uploaded.get(name)
        path = DIST / name
        if not asset or asset["state"] != "uploaded" or asset["size"] != path.stat().st_size:
            raise RuntimeError(f"Missing or incomplete upload for {name}")
        if asset.get("digest") and asset["digest"] != "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest():
            raise RuntimeError(f"Checksum mismatch for {name}")


def publish_release(release_id):
    if not current():
        raise RuntimeError("main changed during promotion")
    path = f"releases/{release_id}"
    try:
        api(path, "-X", "PATCH", "-F", "draft=false", "-f", "make_latest=true")
    except Exception:
        # A timeout can occur after GitHub already published the release.
        if api(path)["draft"]:
            raise


def main(command):
    sha = os.environ["GITHUB_SHA"]
    releases = listings("releases")
    tag = version(sha, listings("tags"), releases) if current() else None
    if command == "check":
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("publish=" + ("true" if tag else "false"), file=output)
        return
    if not tag:
        print("Skipping outdated or already released commit")
        return
    owner = os.environ["GITHUB_REPOSITORY_OWNER"].lower()
    images = {}
    for component in ("backend", "frontend"):
        image = f"ghcr.io/{owner}/monitor-server-{component}"
        value = json.loads((DIST / f"{component}.json").read_text())["containerimage.digest"]
        if digest(f"{image}:sha-{sha}") != value:
            raise RuntimeError(f"Staged image changed for {image}")
        images[image] = value
    release_id = draft(tag, sha, images, releases)
    try:
        run("gh", "release", "upload", tag, "--clobber", *(str(DIST / f) for f in ASSETS))
        verify_assets(api(f"releases/{release_id}")["assets"])
        for image, value in images.items():
            tag_image(image, value, tag)
        if not current():
            raise RuntimeError("main changed before promotion")
        promote(images, lambda: publish_release(release_id))
    except Exception:
        path = f"releases/{release_id}"
        if api(path)["draft"]:
            run("gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}", "-X", "DELETE")
        raise
    print(f"Published {tag} at {sha}")


if __name__ == "__main__":
    if sys.argv[1:] not in (["check"], ["publish"]):
        sys.exit("Usage: release.py check|publish")
    main(sys.argv[1])
