#!/usr/bin/env python3
"""Stop the server that owns a brainstorming session.

Usage: python3 stop_server.py <session_dir>
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    from server_control import read_control, stop_at

    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print(json.dumps({'error': 'Usage: stop_server.py <session_dir>'}))
        return 1
    session = Path(os.path.abspath(args[0]))
    try:
        endpoint = read_control(session)
    except FileNotFoundError:
        endpoint = None
    except (OSError, ValueError):
        print(json.dumps({'error': 'Cannot verify server control metadata'}))
        return 1

    if endpoint is None:
        print(json.dumps({'status': 'not_running'}))
        return 0
    try:
        stop_at(session, *endpoint)
    except (OSError, ValueError):
        print(json.dumps({'error': 'Cannot verify or stop the managed server'}))
        return 1
    print(json.dumps({'status': 'stopped'}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
