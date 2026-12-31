import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import release


class ReleaseTest(unittest.TestCase):
    def test_release_tag(self):
        self.assertEqual(release.release_tag("refs/tags/v1.10.25"), "v1.10.25")
        for ref in ("refs/heads/main", "refs/heads/v1.2.3", "refs/tags/latest",
                    "refs/tags/v1.2", "refs/tags/v1.02.3", "refs/tags/v1.2.3-rc1"):
            self.assertIsNone(release.release_tag(ref))

    @patch("release.api")
    def test_lightweight_and_annotated_tags(self, api):
        commit = {"object": {"type": "commit", "sha": "abc"}}
        api.side_effect = [commit, {"object": {"type": "tag", "sha": "def"}}, commit]
        self.assertTrue(release.current("v1.2.3", "abc"))
        api.assert_called_with("git/ref/tags/v1.2.3")
        self.assertTrue(release.current("v1.2.3", "abc"))
        api.assert_called_with("git/tags/def")

    @patch.dict(os.environ, GITHUB_SHA="abc", GITHUB_REF="refs/tags/v1.2.3")
    @patch("release.listings", return_value=[{"tag_name": "v1.2.3", "draft": False}])
    @patch("release.draft")
    def test_rerun(self, draft, _):
        release.main("publish")
        draft.assert_not_called()

    @patch.dict(os.environ, GITHUB_SHA="old", GITHUB_REF="refs/tags/v1.2.3")
    @patch("release.listings", return_value=[])
    @patch("release.current", return_value=False)
    @patch("release.draft")
    def test_moved_tag(self, draft, *_):
        with self.assertRaisesRegex(RuntimeError, "triggering commit"):
            release.main("publish")
        draft.assert_not_called()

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
        release.publish_release(123, "v1.2.3", "abc")

    @patch.dict(os.environ, GITHUB_SHA="abc", GITHUB_REF="refs/tags/v2.4.7", GITHUB_REPOSITORY_OWNER="Owner", GITHUB_REPOSITORY="Owner/repo")
    @patch("release.listings", return_value=[{"tag_name": "v2.4.6", "draft": False, "target_commitish": "abc"}])
    @patch("release.current", return_value=True)
    @patch("release.digest", return_value="digest")
    @patch("release.tag_image")
    @patch("release.run")
    @patch("release.api")
    def test_publish_flow(self, api, run, tag, *_):
        with TemporaryDirectory() as directory, patch.object(release, "DIST", Path(directory)):
            for component in ("backend", "frontend"):
                (release.DIST / f"{component}.json").write_text('{"containerimage.digest":"digest"}')
            api.side_effect = [{"body": "Changes"}, {"id": 1}, {"draft": False}]
            release.main("publish")
            self.assertIn("tag_name=v2.4.7", api.call_args_list[1].args)
            self.assertIn("draft=true", api.call_args_list[1].args)
            self.assertIn("make_latest=true", api.call_args.args)
            self.assertEqual([c.args[2] for c in tag.call_args_list], ["v2.4.7", "v2.4.7", "latest", "latest"])
            run.assert_not_called()
            notes = api.call_args_list[1].args[-1]
            self.assertEqual(notes.count("docker pull "), 2)
            self.assertIn("Settings → Beszel", notes)
            tag.reset_mock()
            tag.side_effect = RuntimeError("tag rejected")
            api.side_effect = [{"body": "Changes"}, {"id": 2}, {"draft": True}]
            with self.assertRaises(RuntimeError):
                release.main("publish")
            self.assertEqual(run.call_args.args[-1], "DELETE")
