#!/usr/bin/env python3
"""Start the brainstorm server and output connection info.

Usage: python3 start_server.py [--project-dir <path>] [--host <bind-host>] [--url-host <display-host>] [--foreground] [--background]
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def stop_child(process: subprocess.Popen) -> None:
    """Clean up a child still owned by the current launcher."""
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=2)


def wait_until_ready(process: subprocess.Popen, log_path: Path) -> dict | None:
    """Wait for a complete readiness record from the started child."""
    deadline = time.monotonic() + 5
    with log_path.open(encoding="utf-8", errors="replace") as log:
        while time.monotonic() < deadline and process.poll() is None:
            position = log.tell()
            line = log.readline()
            if line.endswith("\n"):
                try:
                    report = json.loads(line)
                except ValueError:
                    continue
                if isinstance(report, dict) and report.get("type") == "server-started":
                    return report
            else:
                log.seek(position)
                time.sleep(0.05)
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Start the brainstorm server")
    parser.add_argument("--project-dir", default="")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--url-host", default="")
    parser.add_argument("--idle-timeout-minutes", type=int, default=240)
    parser.add_argument("--open", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--foreground", "--no-daemon", action="store_true")
    mode.add_argument("--background", "--daemon", action="store_true")
    args = parser.parse_args(argv)

    url_host = args.url_host
    if not url_host:
        url_host = "localhost" if args.host in ("127.0.0.1", "localhost") else args.host

    foreground = args.foreground or (not args.background and bool(os.environ.get("CODEX_CI")))

    session_id = f"{os.getpid()}-{int(time.time())}"
    if args.project_dir:
        project_root = Path(os.path.abspath(args.project_dir)) / ".bota" / "brainstorm"
        project_root.mkdir(parents=True, exist_ok=True)
        session_dir = Path(tempfile.mkdtemp(prefix=f"{session_id}-", dir=project_root))
        port_file = str(project_root / ".last-port")
        token_file = str(project_root / ".last-token")
    else:
        session_dir = Path(tempfile.mkdtemp(prefix="brainstorm-", dir=Path(tempfile.gettempdir()).resolve()))
        port_file = ""
        token_file = None

    state_dir = session_dir / "state"
    log_file = state_dir / "server.log"

    (session_dir / "content").mkdir(parents=True, exist_ok=True)
    state_dir.mkdir(parents=True, exist_ok=True)

    script_dir = Path(__file__).resolve().parent
    env = dict(os.environ)
    env["BRAINSTORM_DIR"] = str(session_dir)
    env["BRAINSTORM_HOST"] = args.host
    env["BRAINSTORM_URL_HOST"] = url_host
    env["BRAINSTORM_MANAGED"] = "1"
    if args.open:
        env["BRAINSTORM_OPEN"] = "1"
    if args.idle_timeout_minutes:
        env["BRAINSTORM_IDLE_TIMEOUT_MS"] = str(args.idle_timeout_minutes * 60 * 1000)
    if port_file:
        env["BRAINSTORM_PORT_FILE"] = port_file
    if token_file:
        env["BRAINSTORM_TOKEN_FILE"] = token_file

    server_cmd = [sys.executable, str(script_dir / "server.py")]

    if foreground:
        proc = subprocess.Popen(server_cmd, cwd=script_dir, env=env)
        try:
            return proc.wait()
        except KeyboardInterrupt:
            stop_child(proc)
            return 130

    try:
        log = os.open(log_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(log, "w", encoding="utf-8") as out:
            proc = subprocess.Popen(
                server_cmd, cwd=script_dir, env=env, stdin=subprocess.DEVNULL,
                stdout=out, stderr=subprocess.STDOUT, start_new_session=True,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
    except OSError:
        print(json.dumps({"error": "Unable to launch the brainstorm server"}))
        return 1

    ready = False
    try:
        report = wait_until_ready(proc, log_file)
        if report is None or proc.poll() is not None:
            print(json.dumps({"error": "Brainstorm server failed to start", "log": str(log_file)}))
            return 1
        print(json.dumps(report))
        ready = True
        return 0
    finally:
        if not ready:
            stop_child(proc)


if __name__ == "__main__":
    raise SystemExit(main())
