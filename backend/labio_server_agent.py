#!/usr/bin/env python3
"""LABIO Server presence agent.

Registers this Linux computer in the LABIO cloud and keeps it online.  Job
execution is deliberately disabled until the local scientific runtimes are
validated; the agent therefore never claims work it cannot safely execute.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import socket
import stat
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


API_BASE = os.environ.get("LABIO_API_BASE", "https://api.labio.network").rstrip("/")
CONFIG_DIR = Path.home() / ".config" / "labio-node"
CREDENTIALS_FILE = CONFIG_DIR / "credentials.json"
STATE_FILE = CONFIG_DIR / "state.json"
AUTHORIZE_HOST = "127.0.0.1"
AUTHORIZE_PORT = 8765
NODE_NAME = f"LABIO Server - {socket.gethostname()}"


def memory_mb() -> int:
    try:
        for line in Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
            if line.startswith("MemTotal:"):
                return int(line.split()[1]) // 1024
    except (OSError, ValueError, IndexError):
        pass
    return 0


def write_private_json(path: Path, value: dict) -> None:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
    os.chmod(temp, stat.S_IRUSR | stat.S_IWUSR)
    temp.replace(path)


def read_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def api_request(path: str, token: str, method: str = "GET", body: dict | None = None):
    payload = None if body is None else json.dumps(body).encode("utf-8")
    request = urllib.request.Request(
        f"{API_BASE}{path}",
        data=payload,
        method=method,
        headers={
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
            **({"Content-Type": "application/json"} if payload is not None else {}),
        },
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        raw = response.read()
        return json.loads(raw) if raw else {}


def get_token() -> str:
    token = str(read_json(CREDENTIALS_FILE).get("access_token") or "").strip()
    if not token:
        raise RuntimeError("Este computador ainda não foi autorizado.")
    return token


def register_or_recover(token: str) -> dict:
    state = read_json(STATE_FILE)
    node_id = str(state.get("node_id") or "").strip()
    if node_id:
        try:
            api_request(
                f"/nodes/{node_id}/heartbeat",
                token,
                "POST",
                {"capabilities": ["server-linux", "headless", "presence-only"]},
            )
            return state
        except urllib.error.HTTPError as exc:
            if exc.code not in (401, 403, 404):
                raise

    try:
        existing = api_request("/me/nodes", token)
        nodes = existing if isinstance(existing, list) else existing.get("nodes", [])
        for node in nodes:
            if str(node.get("name") or "") == NODE_NAME:
                state = {"node_id": str(node["id"]), "name": NODE_NAME}
                write_private_json(STATE_FILE, state)
                return state
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise RuntimeError("A autorização LABIO expirou; autorize novamente.") from exc
        raise

    node = api_request(
        "/nodes/register",
        token,
        "POST",
        {
            "name": NODE_NAME,
            "platform": "linux-server",
            "architecture": platform.machine() or "x86_64",
            "cpu_threads": max(1, os.cpu_count() or 1),
            "memory_mb": memory_mb(),
        },
    )
    state = {"node_id": str(node["id"]), "name": NODE_NAME}
    write_private_json(STATE_FILE, state)
    return state


def heartbeat_forever() -> None:
    backoff = 5
    while True:
        try:
            token = get_token()
            state = register_or_recover(token)
            api_request(
                f"/nodes/{state['node_id']}/heartbeat",
                token,
                "POST",
                {"capabilities": ["server-linux", "headless", "presence-only"]},
            )
            print(f"LABIO Server online: {state['name']} ({state['node_id']})", flush=True)
            backoff = 5
            time.sleep(20)
        except KeyboardInterrupt:
            return
        except Exception as exc:
            print(f"LABIO Server aguardando reconexão: {exc}", file=sys.stderr, flush=True)
            time.sleep(backoff)
            backoff = min(60, backoff * 2)


class AuthorizeHandler(BaseHTTPRequestHandler):
    saved = False

    def _headers(self, status: int = 200) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:8080")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.end_headers()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._headers(204)

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/authorize":
            self._headers(404)
            return
        try:
            length = min(65536, int(self.headers.get("Content-Length", "0")))
            body = json.loads(self.rfile.read(length))
            token = str(body.get("access_token") or "").strip()
            if not token:
                raise ValueError("token ausente")
            profile = api_request("/auth/me", token)
            write_private_json(CREDENTIALS_FILE, {"access_token": token})
            state = register_or_recover(token)
            AuthorizeHandler.saved = True
            self._headers(200)
            self.wfile.write(json.dumps({
                "ok": True,
                "node": state.get("name"),
                "account": profile.get("email", "conta LABIO"),
            }).encode("utf-8"))
        except Exception as exc:
            self._headers(400)
            self.wfile.write(json.dumps({"ok": False, "detail": str(exc)}).encode("utf-8"))

    def log_message(self, *_args) -> None:
        return


def authorize() -> None:
    server = ThreadingHTTPServer((AUTHORIZE_HOST, AUTHORIZE_PORT), AuthorizeHandler)
    server.timeout = 1
    print(f"Aguardando autorização em {AUTHORIZE_HOST}:{AUTHORIZE_PORT}...", flush=True)
    deadline = time.monotonic() + 900
    while time.monotonic() < deadline and not AuthorizeHandler.saved:
        server.handle_request()
    server.server_close()
    if not AuthorizeHandler.saved:
        raise RuntimeError("A autorização não foi recebida em 15 minutos.")
    print("Autorização concluída.", flush=True)


def status() -> None:
    state = read_json(STATE_FILE)
    token = get_token()
    if not state.get("node_id"):
        raise RuntimeError("Nó ainda não registrado.")
    node = api_request(f"/nodes/{state['node_id']}", token)
    print(json.dumps(node, indent=2, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=("run", "authorize", "status"), nargs="?", default="run")
    args = parser.parse_args()
    {"run": heartbeat_forever, "authorize": authorize, "status": status}[args.command]()


if __name__ == "__main__":
    main()
