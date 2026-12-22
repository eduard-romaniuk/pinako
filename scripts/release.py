"""Work out Pinako's next version and its release notes from the commits.

Run with plain Python 3 inside a full clone (tags included):

    python scripts/release.py plan          # version and notes since the last tag
    python scripts/release.py check BASE    # check the commits of a pull request

Every push to master becomes a version (.github/workflows/publish-images.yml).
The newest tag, e.g. v1.2.0, is the only place the version is stored; before
the first tag, the repository's first commit counts as 1.0.0. A line in
a commit message's body says how the version goes up; the biggest change since
the last tag wins:

    (nothing)                 a fix or a small change: 1.2.0 -> 1.2.1
    Version: minor            a new feature: 1.2.0 -> 1.3.0
    Upgrade-Note: <what>      whoever updates has to do <what> by hand:
                              1.2.0 -> 2.0.0

The server reads the notes back for Settings -> About, see
server/pinako/func/updates.py.
"""

import argparse
import html
import os
import re
import subprocess
import sys
from typing import List, NamedTuple, Optional, Tuple

Version = Tuple[int, int, int]

TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")
# also catches near misses such as "version:minor" and "Upgrade note: ..."
VERSION_LINE = re.compile(r"^version\s*:", re.IGNORECASE)
NOTE_LINE = re.compile(r"^upgrade[-_ ]?notes?\s*:", re.IGNORECASE)
NOTE_PREFIX = "Upgrade-Note: "


class Commit(NamedTuple):
    title: str
    minor: bool
    upgrade_notes: List[str]
    problems: List[str]


class Plan(NamedTuple):
    last: Version
    next: Version
    commits: List[Commit]


def read_commit(message: str) -> Commit:
    lines = message.strip().splitlines()
    title = lines[0].strip() if lines else ""
    minor = False
    notes = []  # type: List[str]
    problems = []  # type: List[str]
    in_note = False
    for line in lines[1:]:
        if in_note and line[:1] in (" ", "\t") and line.strip():
            # a long note goes on in indented lines
            notes[-1] += " " + line.strip()
            continue
        in_note = False
        line = line.rstrip()
        if VERSION_LINE.match(line):
            if line == "Version: minor":
                minor = True
            else:
                problems.append(
                    '%s: "%s" should be "Version: minor". A fix needs no '
                    'line, and a major version needs "Upgrade-Note: <what '
                    'to do>".' % (title, line)
                )
        elif NOTE_LINE.match(line):
            text = line[len(NOTE_PREFIX) :].strip()
            if line.startswith(NOTE_PREFIX) and text:
                notes.append(text)
                in_note = True
            else:
                problems.append(
                    '%s: "%s" should be "Upgrade-Note: <what to do>".'
                    % (title, line)
                )
    return Commit(title, minor, notes, problems)


def next_version(last: Version, commits: List[Commit]) -> Version:
    major, minor, patch = last
    if any(c.upgrade_notes for c in commits):
        return (major + 1, 0, 0)
    if any(c.minor for c in commits):
        return (major, minor + 1, 0)
    return (major, minor, patch + 1)


def fmt(version: Version) -> str:
    return "%d.%d.%d" % version


def _escape(text: str) -> str:
    # as typed: no HTML, and no @name that would notify someone
    return html.escape(text, quote=False).replace("@", "&#64;")


def notes(commits: List[Commit]) -> str:
    parts = [
        "**Before you update:** " + _escape(note)
        for commit in commits
        for note in commit.upgrade_notes
    ]
    parts.append("\n".join("- " + _escape(c.title) for c in commits))
    return "\n\n".join(parts) + "\n"


def _git(*args: str) -> str:
    return subprocess.run(
        ("git",) + args,
        check=True,
        stdout=subprocess.PIPE,
        encoding="utf-8",
    ).stdout


def last_release() -> Tuple[Version, str]:
    """The newest version and the commit or tag it is at."""
    found = [TAG.match(tag) for tag in _git("tag", "--list", "v*").split()]
    versions = [tuple(int(n) for n in m.groups()) for m in found if m]
    if not versions:
        return (1, 0, 0), _git("rev-list", "--max-parents=0", "HEAD").split()[0]
    last = max(versions)
    return last, "v" + fmt(last)  # type: ignore


def read_commits(since: str) -> List[Commit]:
    """Commits after `since`, oldest first."""
    out = _git(
        "log", "--reverse", "--no-merges", "--format=%B%x00", since + "..HEAD"
    )
    return [read_commit(m) for m in out.split("\0") if m.strip()]


def plan() -> Optional[Plan]:
    """The next release, or None when a tag already covers this commit."""
    last, since = last_release()
    commits = read_commits(since)
    if not commits:
        return None
    return Plan(last, next_version(last, commits), commits)


def _append(env: str, text: str) -> None:
    """Add to a file GitHub Actions reads, e.g. GITHUB_OUTPUT."""
    path = os.environ.get(env)
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(text)


def run_plan(notes_file: Optional[str]) -> None:
    found = plan()
    if not found:
        print("Nothing to release: a newer version covers this commit.")
        _append("GITHUB_OUTPUT", "version=\n")
        return
    for commit in found.commits:
        for problem in commit.problems:
            print("::warning::" + problem)
    version, text = fmt(found.next), notes(found.commits)
    print("%s -> %s\n\n%s" % (fmt(found.last), version, text))
    _append("GITHUB_OUTPUT", "version=%s\n" % version)
    _append("GITHUB_STEP_SUMMARY", "## Pinako %s\n\n%s" % (version, text))
    if notes_file:
        with open(notes_file, "w", encoding="utf-8") as handle:
            handle.write(text)


def run_check(base: str) -> None:
    problems = [p for c in read_commits(base) for p in c.problems]
    for problem in problems:
        print("::error::" + problem)
    if problems:
        sys.exit(1)
    found = plan()
    if found:
        text = "Merged now, this becomes Pinako %s." % fmt(found.next)
        print("::notice title=Next version::" + text)
        _append("GITHUB_STEP_SUMMARY", text + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Version and release notes")
    commands = parser.add_subparsers(dest="command", required=True)
    plan_args = commands.add_parser("plan")
    plan_args.add_argument("--notes-file")
    check_args = commands.add_parser("check")
    check_args.add_argument("base")
    args = parser.parse_args()
    if args.command == "plan":
        run_plan(args.notes_file)
    else:
        run_check(args.base)


if __name__ == "__main__":
    main()
