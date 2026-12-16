import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import release


class ReleaseTest(unittest.TestCase):
    def test_versions(self):
        tags = [{"name": name} for name in ("dev", "v3.0.0-rc1", "1.0", "v1.02.0")]
        self.assertEqual(release.version("a", tags, []), "v0.1.0")
        tags += [{"name": name} for name in ("v1.9.9", "v1.10.10", "v1.10.2")]
        self.assertEqual(release.version("b", tags, []), "v1.10.11")

    def test_rerun(self):
        item = {"target_commitish": "abc", "tag_name": "v0.1.0", "draft": True}
        self.assertEqual(release.version("abc", [], [item]), "v0.1.0")
        item["draft"] = False
        self.assertIsNone(release.version("abc", [], [item]))

    @patch.dict(os.environ, GITHUB_SHA="old")
    @patch("release.listings", return_value=[])
    @patch("release.current", return_value=False)
    @patch("release.draft")
    def test_superseded(self, draft, *_):
        release.main("publish")
        draft.assert_not_called()

    def test_incomplete_upload(self):
        with self.assertRaises(RuntimeError):
            release.verify_assets([])

    @patch("release.digest", side_effect=["old-a", "old-b"])
    @patch("release.tag_image")
    def test_rollback(self, tag, _):
        with self.assertRaises(RuntimeError):
            release.promote({"a": "new-a", "b": "new-b"}, Mock(side_effect=RuntimeError))
        self.assertEqual([c.args for c in tag.call_args_list], [
            ("a", "new-a", "latest"), ("b", "new-b", "latest"),
            ("b", "old-b", "latest"), ("a", "old-a", "latest")])

    @patch("release.digest", return_value=None)
    @patch("release.tag_image")
    def test_first_release(self, tag, _):
        publish = Mock()
        release.promote({"a": "digest"}, publish)
        tag.assert_called_once_with("a", "digest", "latest")
        publish.assert_called_once_with()

    @patch("release.current", return_value=True)
    @patch("release.api", side_effect=[TimeoutError, {"draft": False}])
    def test_confirmation_after_timeout(self, *_):
        release.publish_release(123)

    @patch.dict(os.environ, GITHUB_SHA="abc", GITHUB_REPOSITORY_OWNER="Owner", GITHUB_REPOSITORY="Owner/repo")
    @patch("release.listings", return_value=[])
    @patch("release.current", return_value=True)
    @patch("release.digest", return_value="digest")
    @patch("release.tag_image")
    @patch("release.run")
    @patch("release.api")
    def test_publish_flow(self, api, run, tag, *_):
        with TemporaryDirectory() as directory, patch.object(release, "DIST", Path(directory)):
            for component in ("backend", "frontend"):
                (release.DIST / f"{component}.json").write_text('{"containerimage.digest":"digest"}')
            for name in release.ASSETS:
                (release.DIST / name).write_bytes(b"asset")
            assets = [{"name": n, "size": 5, "state": "uploaded"} for n in release.ASSETS]
            api.side_effect = [{"body": "Changes"}, {"id": 1}, {"assets": assets}, {"draft": False}]
            release.main("publish")
            self.assertIn("tag_name=v0.1.0", api.call_args_list[1].args)
            self.assertIn("draft=true", api.call_args_list[1].args)
            self.assertIn("make_latest=true", api.call_args.args)
            self.assertEqual([c.args[2] for c in tag.call_args_list], ["v0.1.0", "v0.1.0", "latest", "latest"])
            tag.reset_mock()
            api.side_effect = [{"body": "Changes"}, {"id": 2}, {"assets": assets[:-1]}, {"draft": True}]
            with self.assertRaises(RuntimeError):
                release.main("publish")
            tag.assert_not_called()
            self.assertEqual(run.call_args.args[-1], "DELETE")
