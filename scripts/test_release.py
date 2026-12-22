"""Tests for release.py: python scripts/test_release.py"""

import os
import subprocess
import tempfile
import unittest

import release


def commits(*messages):
    return [release.read_commit(m) for m in messages]


class ReadCommitTest(unittest.TestCase):
    def test_plain_commit(self):
        commit = release.read_commit("Fix the tile size\n\nLonger text.\n")
        self.assertEqual(commit, ("Fix the tile size", False, [], []))

    def test_minor(self):
        commit = release.read_commit(
            "Add a page\n\nVersion: minor\n\nCo-Authored-By: A <a@b.c>"
        )
        self.assertTrue(commit.minor)
        self.assertEqual(commit.problems, [])

    def test_upgrade_note_over_several_lines(self):
        commit = release.read_commit(
            "Move settings\n\nUpgrade-Note: Add X to .env\n  and restart.\nMore"
        )
        self.assertEqual(
            commit.upgrade_notes, ["Add X to .env and restart."]
        )

    def test_misspelled_lines(self):
        for line in (
            "version: minor",
            "Version: Minor",
            "Version: major",
            "Version:minor",
            "Upgrade note: do it",
            "Upgrade-Notes: do it",
            "Upgrade-Note:",
        ):
            commit = release.read_commit("Title\n\n" + line)
            self.assertEqual(len(commit.problems), 1, line)
            self.assertFalse(commit.minor or commit.upgrade_notes, line)

    def test_title_is_not_a_version_line(self):
        self.assertEqual(release.read_commit("Version: big").problems, [])


class NextVersionTest(unittest.TestCase):
    def test_biggest_change_wins(self):
        fix, minor = "Fix it", "Add it\n\nVersion: minor"
        major = "Move it\n\nUpgrade-Note: Do it"
        for messages, expected in (
            ([fix, fix], (1, 2, 4)),
            ([fix, minor, fix], (1, 3, 0)),
            ([minor, major, fix], (2, 0, 0)),
        ):
            self.assertEqual(
                release.next_version((1, 2, 3), commits(*messages)), expected
            )


class NotesTest(unittest.TestCase):
    def test_notes(self):
        self.assertEqual(
            release.notes(
                commits(
                    "Fix <b> for @someone",
                    "Move it\n\nUpgrade-Note: Set A & B",
                )
            ),
            "**Before you update:** Set A &amp; B\n\n"
            "- Fix &lt;b&gt; for &#64;someone\n"
            "- Move it\n",
        )


class PlanTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(folder.name)
        self.git("init", "-q")
        self.commit("First")

    def git(self, *args):
        subprocess.run(
            ("git", "-c", "user.name=t", "-c", "user.email=t@example.com")
            + args,
            check=True,
            stdout=subprocess.DEVNULL,
        )

    def commit(self, message):
        self.git("commit", "-q", "--allow-empty", "-m", message)

    def test_plan_since_the_newest_tag(self):
        self.git("tag", "v1.9.0")
        self.commit("Second")
        self.git("tag", "v1.10.0")
        self.git("tag", "v2-draft")
        self.commit("Third")
        self.commit("Fourth\n\nVersion: minor")
        found = release.plan()
        self.assertEqual(found.next, (1, 11, 0))
        self.assertEqual([c.title for c in found.commits], ["Third", "Fourth"])

    def test_nothing_to_do_for_a_covered_commit(self):
        self.commit("Second")
        self.git("tag", "v1.0.1")
        self.assertIsNone(release.plan())
        self.git("checkout", "-q", "HEAD~1")
        self.assertIsNone(release.plan())

    def test_first_commit_counts_as_the_first_version(self):
        self.assertIsNone(release.plan())
        self.commit("Second")
        found = release.plan()
        self.assertEqual((found.last, found.next), ((1, 0, 0), (1, 0, 1)))
        self.assertEqual([c.title for c in found.commits], ["Second"])


if __name__ == "__main__":
    unittest.main()
