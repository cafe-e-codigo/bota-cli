"""Private loopback control for a managed brainstorming session."""

from __future__ import annotations

import hmac
import json
import os
import secrets
import socket
import stat
import time
from contextlib import contextmanager
from pathlib import Path

CONTROL_FILE = 'server-control'
LOOPBACK = '127.0.0.1'
HANDSHAKE_TIMEOUT = 1.0
STOP_TIMEOUT = 4.0
PROOF_SIZE = 32


@contextmanager
def open_directory(path: Path):
    """Keep directory identity stable while opening a state file."""
    if os.open not in os.supports_dir_fd or not hasattr(os, 'O_DIRECTORY') or not hasattr(os, 'O_NOFOLLOW'):
        raise OSError('secure directory operations are unavailable')
    resolved = path.absolute()
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    current = os.open(resolved.anchor, flags)
    try:
        for component in resolved.parts[1:]:
            child = os.open(component, flags, dir_fd=current)
            os.close(current)
            current = child
        yield current
    finally:
        os.close(current)


def read_control(session: Path) -> tuple[int, bytes] | None:
    """Read private endpoint metadata from an owned session."""
    if not hasattr(os, 'O_NONBLOCK'):
        raise OSError('secure state reads are unavailable')
    with open_directory(session / 'state') as directory:
        try:
            handle = os.open(
                CONTROL_FILE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory
            )
        except FileNotFoundError:
            try:
                os.stat('server.pid', dir_fd=directory, follow_symlinks=False)
            except FileNotFoundError:
                return None
            raise ValueError('Legacy server identity cannot be verified')
        with os.fdopen(handle, 'rb') as metadata:
            st = os.fstat(metadata.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1 or st.st_mode & 0o077:
                raise ValueError('Invalid server control file')
            if hasattr(os, 'getuid') and st.st_uid != os.getuid():
                raise ValueError('Invalid server control owner')
            raw = metadata.read(1025)
            if len(raw) > 1024:
                raise ValueError('Oversized server control metadata')
            data = json.loads(raw)
    port = data.get('port') if isinstance(data, dict) else None
    key = data.get('key') if isinstance(data, dict) else None
    if type(port) is not int or not 1 <= port <= 65535 or not isinstance(key, str) or len(key) != 64:
        raise ValueError('Invalid server control metadata')
    secret = bytes.fromhex(key)
    if len(secret) != PROOF_SIZE:
        raise ValueError('Invalid server control key')
    return port, secret


def proof(key: bytes, label: bytes, session: Path, challenge: bytes) -> bytes:
    return hmac.digest(key, label + b'\0' + os.fsencode(session) + b'\0' + challenge, 'sha256')


def receive(connection: socket.socket, size: int, timeout: float) -> bytes:
    deadline = time.monotonic() + timeout
    value = bytearray()
    while len(value) < size:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError('Server control timed out')
        connection.settimeout(remaining)
        chunk = connection.recv(size - len(value))
        if not chunk:
            raise ConnectionError('Server control connection closed')
        value.extend(chunk)
    return bytes(value)


def stop_at(session: Path, port: int, key: bytes) -> None:
    """Send a shutdown request only after the peer proves session ownership."""
    with socket.create_connection((LOOPBACK, port), timeout=HANDSHAKE_TIMEOUT) as connection:
        greeting = receive(connection, 2 * PROOF_SIZE, HANDSHAKE_TIMEOUT)
        challenge, response = greeting[:PROOF_SIZE], greeting[PROOF_SIZE:]
        if not hmac.compare_digest(proof(key, b'hello', session, challenge), response):
            raise ValueError('Server control identity did not match')
        connection.sendall(proof(key, b'stop', session, challenge))
        acknowledgment = receive(connection, PROOF_SIZE, STOP_TIMEOUT)
        if not hmac.compare_digest(proof(key, b'stopped', session, challenge), acknowledgment):
            raise ValueError('Server did not confirm shutdown')


def listen_for_stop(listener, key, session, shutdown, finished, clean_shutdown):
    """Accept an authenticated shutdown on the private listener."""
    with listener:
        listener.settimeout(0.2)
        while not finished.is_set():
            try:
                connection, _ = listener.accept()
            except TimeoutError:
                continue
            with connection:
                try:
                    challenge = secrets.token_bytes(PROOF_SIZE)
                    connection.settimeout(HANDSHAKE_TIMEOUT)
                    connection.sendall(challenge + proof(key, b'hello', session, challenge))
                    request = receive(connection, PROOF_SIZE, HANDSHAKE_TIMEOUT)
                    if not hmac.compare_digest(proof(key, b'stop', session, challenge), request):
                        continue
                    shutdown('stop_server.py')
                    if finished.wait(STOP_TIMEOUT) and clean_shutdown.is_set():
                        connection.sendall(proof(key, b'stopped', session, challenge))
                except OSError:
                    continue
                return
