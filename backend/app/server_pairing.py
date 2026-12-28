"""Persistent lAbio Server pairing, scoped to the authenticated LABIO account."""

import base64
import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import psycopg
from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field


class RegisterStart(BaseModel):
    proof_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    device_id: str = Field(min_length=8, max_length=180)
    agent_version: str = Field(default="", max_length=80)
    hardware: dict[str, Any] = Field(default_factory=dict)
    resource_policy: dict[str, Any] = Field(default_factory=dict)
    tools: list[Any] = Field(default_factory=list)
    container_runtimes: list[Any] = Field(default_factory=list)


class AuthorizeRegistration(BaseModel):
    name: str = Field(default="", max_length=140)
    mode: str = "personal"
    organization_id: str = Field(default="", max_length=140)
    availability: str = "idle_only"
    usage_policy: str = "labio_network"
    allowed_domains: list[str] = Field(default_factory=list)
    resource_policy: dict[str, Any] | None = None


class Heartbeat(BaseModel):
    server_id: str
    device_id: str
    agent_version: str = ""
    status: str = "online"
    hardware: dict[str, Any] = Field(default_factory=dict)
    resource_policy: dict[str, Any] = Field(default_factory=dict)
    tools: list[Any] = Field(default_factory=list)
    container_runtimes: list[Any] = Field(default_factory=list)
    time: datetime | None = None


def _now():
    return datetime.now(timezone.utc)


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _check_pairing_proof(request, authorization):
    expected = request.get("proof_hash")
    supplied = (authorization or "").removeprefix("Bearer ")
    if not isinstance(expected, str) or not (authorization or "").startswith("Bearer ") or not re.fullmatch(r"[0-9a-f]{64}", supplied) or not secrets.compare_digest(expected, _token_hash(supplied)):
        raise HTTPException(401, "Prova de posse do dispositivo inválida")


def _fernet(jwt_secret):
    key = os.getenv("SERVER_TOKEN_ENCRYPTION_KEY", "").strip()
    if not key:
        key = base64.urlsafe_b64encode(hashlib.sha256((jwt_secret + ":server-pairing").encode()).digest()).decode()
    return Fernet(key.encode())


def _policy(policy, hardware):
    """Only allow limits no greater than the machine's reported capacity."""
    result = dict(policy or {})
    if result.get("configured") is False:
        return {"configured": False, "cpu_cores": 0, "cpu_threads": 0,
                "memory_bytes": 0, "storage_bytes": 0, "max_concurrent_jobs": 0,
                "gpu_enabled": False, "gpu_indexes": [], "vram_limit_bytes": 0}
    bounds = {
        "cpu_cores": hardware.get("physical_cores", 0),
        "cpu_threads": hardware.get("logical_cpus", 0),
        "memory_bytes": hardware.get("memory_bytes", 0),
        "storage_bytes": hardware.get("storage_free_bytes", 0),
    }
    for key, maximum in bounds.items():
        value = result.get(key, 0)
        if not isinstance(value, int) or isinstance(value, bool) or value < 0 or value > int(maximum or 0):
            raise HTTPException(422, f"Limite inválido para {key}")
    jobs = result.get("max_concurrent_jobs", 1)
    if not isinstance(jobs, int) or isinstance(jobs, bool) or not 1 <= jobs <= 128:
        raise HTTPException(422, "Limite inválido de jobs simultâneos")
    gpus = hardware.get("gpus") or []
    indexes = result.get("gpu_indexes") or []
    if not isinstance(indexes, list) or any(not isinstance(i, int) or i < 0 or i >= len(gpus) for i in indexes):
        raise HTTPException(422, "GPU inválida")
    if result.get("gpu_enabled") and not gpus:
        raise HTTPException(422, "Nenhuma GPU detectada")
    vram = result.get("vram_limit_bytes", 0)
    if not isinstance(vram, int) or vram < 0 or (vram and (not indexes or vram > min(int(gpus[i].get("memory_bytes", 0)) for i in indexes))):
        raise HTTPException(422, "Limite inválido de VRAM")
    result["configured"] = True
    return result


def create_server_router(db_dsn, require_user_id, jwt_secret):
    router = APIRouter()
    cipher = _fernet(jwt_secret)

    def conn():
        return psycopg.connect(db_dsn, row_factory=dict_row)

    def server_for_token(cur, authorization):
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(401, "Token do servidor ausente")
        cur.execute("SELECT * FROM server_nodes WHERE access_token_hash=%s FOR UPDATE", (_token_hash(authorization.split(" ", 1)[1].strip()),))
        server = cur.fetchone()
        if not server:
            raise HTTPException(401, "Token do servidor inválido")
        return server

    def view(server):
        last = server["last_seen"]
        online = bool(last and (_now() - last).total_seconds() <= 90)
        return {
            "server_id": server["server_id"],
            "device_id": server["device_id"],
            "name": server["name"],
            "mode": server["mode"],
            "organization_id": server["organization_id"] or "",
            "availability": server["availability"],
            "usage_policy": server["usage_policy"],
            "agent_version": server["agent_version"],
            "status": "online" if online else "offline",
            "last_seen": last,
            "hardware": server["hardware"],
            "resource_policy": server["resource_policy"],
            "container_runtimes": server["container_runtimes"],
            "created_at": server["created_at"],
        }

    @router.post("/v1/servers/register/start")
    def register_start(body: RegisterStart):
        if not re.fullmatch(r"[A-Za-z0-9._:-]+", body.device_id):
            raise HTTPException(422, "Device ID inválido")
        code_raw = secrets.token_hex(6).upper()
        code = code_raw[:6] + "-" + code_raw[6:]
        with conn() as db, db.cursor() as cur:
            cur.execute("UPDATE server_pairings SET status='expired' WHERE device_id=%s AND status='pending'", (body.device_id,))
            cur.execute("INSERT INTO server_pairings(pairing_code,device_id,request_payload,expires_at) VALUES (%s,%s,%s,%s)", (code, body.device_id, Jsonb(body.model_dump(mode="json")), _now() + timedelta(minutes=10)))
        return {"pairing_code": code, "verification_uri": f"https://labio.network/server/register?code={code}", "expires_in_seconds": 600, "poll_interval_seconds": 3}

    @router.get("/v1/servers/register/status")
    def register_status(response: Response, device_id: str = Query(...), pairing_code: str = Query(...), authorization: str | None = Header(default=None)):
        response.headers["Cache-Control"] = "no-store"
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT * FROM server_pairings WHERE pairing_code=%s AND device_id=%s FOR UPDATE", (pairing_code.upper(), device_id))
            pair = cur.fetchone()
            if not pair:
                raise HTTPException(404, "Pareamento não encontrado")
            _check_pairing_proof(pair["request_payload"], authorization)
            if pair["expires_at"] < _now():
                cur.execute("UPDATE server_pairings SET status='expired',access_token_encrypted=NULL WHERE pairing_code=%s", (pairing_code.upper(),))
                return {"status": "expired"}
            if pair["status"] != "authorized":
                return {"status": pair["status"]}
            token = cipher.decrypt(pair["access_token_encrypted"].encode()).decode()
            cur.execute("SELECT access_token_hash FROM server_nodes WHERE server_id=%s", (pair["server_id"],))
            current = cur.fetchone()
            if not current or not secrets.compare_digest(current["access_token_hash"], _token_hash(token)):
                return {"status": "expired"}
            return {"status": "authorized", "server_id": pair["server_id"], "access_token": token, "mode": pair["mode"], "organization_id": pair["organization_id"] or "", "allowed_domains": pair["allowed_domains"], "resource_policy": pair["resource_policy"]}

    @router.get("/v1/pairing/{pairing_code}")
    def pairing_info(pairing_code: str, user_id: str = Depends(require_user_id)):
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT * FROM server_pairings WHERE pairing_code=%s", (pairing_code.upper(),))
            pair = cur.fetchone()
        if not pair:
            raise HTTPException(404, "Código não encontrado")
        status = "expired" if pair["status"] == "pending" and pair["expires_at"] < _now() else pair["status"]
        request = pair["request_payload"]
        return {"pairing_code": pair["pairing_code"], "status": status, "device_id": pair["device_id"], "expires_at": pair["expires_at"], "hardware": request.get("hardware") or {}, "resource_policy": request.get("resource_policy") or {}, "agent_version": request.get("agent_version") or ""}

    @router.post("/v1/pairing/{pairing_code}/authorize")
    def authorize(pairing_code: str, body: AuthorizeRegistration, user_id: str = Depends(require_user_id)):
        if body.mode not in {"personal", "institutional"} or body.availability not in {"idle_only", "always", "scheduled"} or body.usage_policy not in {"labio_network", "organization_only", "labio_and_organization"}:
            raise HTTPException(422, "Política de compartilhamento inválida")
        if body.mode == "institutional" and not body.organization_id.strip():
            raise HTTPException(422, "Informe a instituição")
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT * FROM server_pairings WHERE pairing_code=%s FOR UPDATE", (pairing_code.upper(),))
            pair = cur.fetchone()
            if not pair:
                raise HTTPException(404, "Código não encontrado")
            if pair["expires_at"] < _now():
                raise HTTPException(409, "Código expirado")
            if pair["status"] == "authorized":
                if str(pair["owner_user_id"]) != user_id:
                    raise HTTPException(403, "Código já utilizado por outra conta")
                return {"status": "authorized", "server_id": pair["server_id"]}
            if pair["status"] != "pending" or pair["expires_at"] < _now():
                raise HTTPException(409, "Código expirado ou indisponível")
            request = pair["request_payload"]
            hardware = request.get("hardware") or {}
            if not request.get("proof_hash"):
                raise HTTPException(409, "Atualize o agente e gere um novo código")
            inventory_only = True
            if inventory_only and body.mode != "personal":
                raise HTTPException(422, "Piloto conectado: somente conta pessoal")
            policy = _policy({"configured": False} if inventory_only else (body.resource_policy if body.resource_policy is not None else request.get("resource_policy")), hardware)
            cur.execute("SELECT server_id,owner_user_id FROM server_nodes WHERE device_id=%s FOR UPDATE", (pair["device_id"],))
            existing = cur.fetchone()
            if existing and str(existing["owner_user_id"]) != user_id:
                raise HTTPException(409, "Este dispositivo já pertence a outra conta. Procure o suporte para transferi-lo.")
            server_id = existing["server_id"] if existing else "srv_" + secrets.token_hex(8)
            token = "labio_srv_" + secrets.token_urlsafe(32)
            name = body.name.strip() or str(hardware.get("hostname") or pair["device_id"])[:140]
            cur.execute("""INSERT INTO server_nodes(server_id,device_id,owner_user_id,name,mode,organization_id,availability,usage_policy,agent_version,hardware,resource_policy,tools,container_runtimes,access_token_hash,status)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'offline')
                ON CONFLICT(device_id) DO UPDATE SET name=EXCLUDED.name,mode=EXCLUDED.mode,organization_id=EXCLUDED.organization_id,availability=EXCLUDED.availability,usage_policy=EXCLUDED.usage_policy,agent_version=EXCLUDED.agent_version,hardware=EXCLUDED.hardware,resource_policy=EXCLUDED.resource_policy,tools=EXCLUDED.tools,container_runtimes=EXCLUDED.container_runtimes,access_token_hash=EXCLUDED.access_token_hash,status='offline',last_seen=NULL,updated_at=NOW() WHERE server_nodes.owner_user_id=EXCLUDED.owner_user_id RETURNING server_id""",
                (server_id, pair["device_id"], user_id, name, body.mode, body.organization_id.strip() or None, body.availability, body.usage_policy, (request.get("agent_version") or "").removesuffix("-connected") + "-connected", Jsonb(hardware), Jsonb(policy), Jsonb(request.get("tools") or []), Jsonb(request.get("container_runtimes") or []), _token_hash(token)))
            saved = cur.fetchone()
            if not saved:
                raise HTTPException(409, "Dispositivo pertence a outra conta")
            server_id = saved["server_id"]
            cur.execute("""UPDATE server_pairings SET status='authorized',owner_user_id=%s,server_id=%s,access_token_encrypted=%s,mode=%s,organization_id=%s,allowed_domains=%s,resource_policy=%s,authorized_at=NOW() WHERE pairing_code=%s""",
                (user_id, server_id, cipher.encrypt(token.encode()).decode(), body.mode, body.organization_id.strip(), Jsonb(body.allowed_domains), Jsonb(policy), pairing_code.upper()))
        return {"status": "authorized", "server_id": server_id}

    @router.post("/v1/servers/heartbeat")
    def heartbeat(body: Heartbeat, authorization: str | None = Header(default=None)):
        with conn() as db, db.cursor() as cur:
            server = server_for_token(cur, authorization)
            if server["server_id"] != body.server_id or server["device_id"] != body.device_id:
                raise HTTPException(403, "Identidade do servidor incompatível")
            if str(server["agent_version"]).endswith("-connected"):
                server["resource_policy"] = _policy({"configured": False}, {})
                body.agent_version = server["agent_version"]
                cur.execute("UPDATE server_nodes SET resource_policy=%s WHERE server_id=%s", (Jsonb(server["resource_policy"]), body.server_id))
            cur.execute("""UPDATE server_nodes SET agent_version=%s,status=%s,hardware=%s,tools=%s,container_runtimes=%s,last_seen=NOW(),updated_at=NOW() WHERE server_id=%s""",
                (body.agent_version, body.status, Jsonb(body.hardware), Jsonb(body.tools), Jsonb(body.container_runtimes), body.server_id))
        return {"ok": True, "resource_policy": server["resource_policy"]}

    @router.get("/v1/me/servers")
    def my_servers(user_id: str = Depends(require_user_id)):
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT * FROM server_nodes WHERE owner_user_id=%s ORDER BY created_at DESC", (user_id,))
            return [view(server) for server in cur.fetchall()]

    @router.get("/v1/me/servers/{server_id}")
    def my_server(server_id: str, user_id: str = Depends(require_user_id)):
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT * FROM server_nodes WHERE server_id=%s AND owner_user_id=%s", (server_id, user_id))
            server = cur.fetchone()
            if not server:
                raise HTTPException(404, "Servidor não encontrado")
            return view(server)

    @router.delete("/v1/me/servers/{server_id}")
    def revoke_server(server_id: str, user_id: str = Depends(require_user_id)):
        with conn() as db, db.cursor() as cur:
            cur.execute("SELECT server_id FROM server_nodes WHERE server_id=%s AND owner_user_id=%s FOR UPDATE", (server_id, user_id))
            if not cur.fetchone():
                raise HTTPException(404, "Servidor não encontrado")
            cur.execute("UPDATE server_nodes SET access_token_hash=%s,status='offline',last_seen=NULL,resource_policy=%s,updated_at=NOW() WHERE server_id=%s", (_token_hash(secrets.token_urlsafe(48)), Jsonb(_policy({"configured": False}, {})), server_id))
        return {"status": "revoked"}

    @router.get("/v1/servers/{server_id}/jobs")
    def server_jobs(server_id: str, authorization: str | None = Header(default=None)):
        with conn() as db, db.cursor() as cur:
            server = server_for_token(cur, authorization)
            if server["server_id"] != server_id:
                raise HTTPException(403, "Servidor incompatível")
        # The production scheduler does not dispatch lAbio Server jobs yet.
        return []

    return router
