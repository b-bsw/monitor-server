"""Publish a verified pair of GHCR indexes and a matching GitHub release."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys

SEMVER = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
DIST = Path("dist")


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def api(path, *args):
    return json.loads(run("gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}", *args))


def listings(resource):
    pages = api(resource + "?per_page=100", "--paginate", "--slurp")
    return [item for page in pages for item in page]


def current(tag, sha):
    # A lightweight tag points to a commit. An annotated tag points to a tag object.
    obj = api(f"git/ref/tags/{tag}")["object"]
    while obj["type"] == "tag":
        obj = api(f"git/tags/{obj['sha']}")["object"]
    return obj["type"] == "commit" and obj["sha"] == sha


def release_tag(ref):
    prefix = "refs/tags/"
    tag = ref[len(prefix):]
    if ref.startswith(prefix) and SEMVER.fullmatch(tag):
        return tag
    return None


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
    body.append("```")
    body.append("Configure the Snapshot API under Settings → Beszel. See backend/docs/fleet.md before upgrading an older deployment.")
    path = f"releases/{existing['id']}" if existing else "releases"
    release = api(path, "-X", "PATCH" if existing else "POST", "-f", f"tag_name={tag}",
                  "-f", f"name={tag}", "-f", f"target_commitish={sha}", "-F", "draft=true",
                  "-f", "body=" + "\n".join(body))
    return release["id"]


def publish_release(release_id, tag, sha):
    if not current(tag, sha):
        raise RuntimeError("Tag changed during promotion")
    path = f"releases/{release_id}"
    try:
        api(path, "-X", "PATCH", "-F", "draft=false", "-f", "make_latest=true")
    except Exception:
        # A timeout can occur after GitHub already published the release.
        if api(path)["draft"]:
            raise


def main(command):
    sha = os.environ["GITHUB_SHA"]
    tag = release_tag(os.environ["GITHUB_REF"])
    if tag:
        releases = listings("releases")
        if any(r["tag_name"] == tag and not r["draft"] for r in releases):
            tag = None
        elif not current(tag, sha):
            raise RuntimeError("Tag no longer points to the triggering commit")
    if command == "check":
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("publish=" + ("true" if tag else "false"), file=output)
        return
    if not tag:
        print("Skipping invalid or already published tag")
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
        for image, value in images.items():
            tag_image(image, value, tag)
        if not current(tag, sha):
            raise RuntimeError("Tag changed before promotion")
        promote(images, lambda: publish_release(release_id, tag, sha))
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
