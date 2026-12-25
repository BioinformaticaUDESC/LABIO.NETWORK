import os
import unittest
import uuid

import psycopg
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from app.server_pairing import create_server_router


@unittest.skipUnless(os.getenv("LABIO_PAIRING_TEST_DSN"), "Set a disposable PostgreSQL DSN")
def test_pairing_lifecycle():
    dsn = os.environ["LABIO_PAIRING_TEST_DSN"]
    user_id = str(uuid.uuid4())
    with psycopg.connect(dsn) as db:
        db.execute("INSERT INTO users(id,email) VALUES (%s,%s)", (user_id, f"pairing-{user_id}@example.test"))

    def current_user(authorization: str | None = Header(default=None)):
        if authorization != "Bearer user-test":
            raise HTTPException(401, "not authenticated")
        return user_id

    app = FastAPI()
    app.include_router(create_server_router(dsn, current_user, "local-test-secret"))
    client = TestClient(app)
    hardware = {"hostname": "labio-qa", "os": "linux", "cpu_model": "QA CPU", "physical_cores": 4, "logical_cpus": 8, "memory_bytes": 16 * 1073741824, "storage_free_bytes": 100 * 1073741824, "gpus": []}
    started = client.post("/v1/servers/register/start", json={"device_id": "labio-qa-device", "hardware": hardware})
    assert started.status_code == 200
    code = started.json()["pairing_code"]
    assert started.json()["verification_uri"].endswith("/server/register?code=" + code)

    auth = {"Authorization": "Bearer user-test"}
    assert client.get(f"/v1/pairing/{code}").status_code == 401
    info = client.get(f"/v1/pairing/{code}", headers=auth)
    assert info.status_code == 200 and info.json()["hardware"]["hostname"] == "labio-qa"
    policy = {"cpu_cores": 2, "cpu_threads": 4, "memory_bytes": 8 * 1073741824, "storage_bytes": 20 * 1073741824, "max_concurrent_jobs": 1, "gpu_enabled": False, "gpu_indexes": [], "vram_limit_bytes": 0}
    bad = client.post(f"/v1/pairing/{code}/authorize", headers=auth, json={"resource_policy": {**policy, "cpu_threads": 80}})
    assert bad.status_code == 422
    authorized = client.post(f"/v1/pairing/{code}/authorize", headers=auth, json={"name": "Servidor QA", "resource_policy": policy})
    assert authorized.status_code == 200
    server_id = authorized.json()["server_id"]
    registration = client.get("/v1/servers/register/status", params={"device_id": "labio-qa-device", "pairing_code": code})
    assert registration.status_code == 200
    server_token = registration.json()["access_token"]
    assert server_token.startswith("labio_srv_")
    heartbeat = client.post("/v1/servers/heartbeat", headers={"Authorization": "Bearer " + server_token}, json={"server_id": server_id, "device_id": "labio-qa-device", "hardware": hardware, "resource_policy": policy})
    assert heartbeat.status_code == 200
    assert heartbeat.json()["resource_policy"]["cpu_threads"] == 4
    mine = client.get("/v1/me/servers", headers=auth)
    assert mine.status_code == 200
    assert mine.json()[0]["name"] == "Servidor QA"
    assert mine.json()[0]["status"] == "online"
    jobs = client.get(f"/v1/servers/{server_id}/jobs", headers={"Authorization": "Bearer " + server_token})
    assert jobs.status_code == 200 and jobs.json() == []


if __name__ == "__main__":
    test_pairing_lifecycle()
