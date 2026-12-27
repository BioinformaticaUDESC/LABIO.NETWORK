import hashlib
import importlib.util
import os
import secrets
import sys
import uuid

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.testclient import TestClient

dsn = os.environ["LABIO_TEST_DSN"]
directory = os.environ["LABIO_TEST_DIR"]

spec = importlib.util.spec_from_file_location(
    "lease_api", directory + "/lease_api.py"
)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)

def conn():
    return psycopg.connect(dsn, row_factory=dict_row)

def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()

# Adaptador de autenticacao equivalente ao contrato do router.
def server_for_token(cur, authorization):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing token")

    cur.execute(
        "SELECT * FROM server_nodes WHERE access_token_hash=%s",
        (token_hash(authorization.split(" ", 1)[1].strip()),)
    )
    server = cur.fetchone()
    if not server:
        raise HTTPException(401, "Invalid token")
    return server

owner = uuid.uuid4()
researcher = uuid.uuid4()
job = uuid.uuid4()
task = uuid.uuid4()
lease = uuid.uuid4()
token = secrets.token_urlsafe(32)

with conn() as db, db.cursor() as cur:
    cur.execute(
        "INSERT INTO users(id,email) VALUES (%s,%s),(%s,%s)",
        (owner, "owner@example.invalid",
         researcher, "researcher@example.invalid")
    )
    cur.execute(
        "INSERT INTO scientific_jobs(id,user_id,tool) VALUES (%s,%s,'fastp')",
        (job, researcher)
    )
    cur.execute(
        """INSERT INTO job_tasks(id,scientific_job_id,sequence,tool)
           VALUES (%s,%s,1,'fastp')""",
        (task, job)
    )
    cur.execute(
        """INSERT INTO server_nodes(
           server_id,device_id,owner_user_id,name,access_token_hash,
           status,last_seen,sharing_enabled,sharing_scope,
           sharing_revision,sharing_consent_at)
           VALUES (
           'api-test','api-test-device',%s,'API Test',%s,
           'online',clock_timestamp(),true,'network',
           1,clock_timestamp())""",
        (owner, token_hash(token))
    )
    cur.execute(
        """SELECT acquire_integrated_server_lease(
           %s,%s,'api-test',1,'{}'::jsonb) AS lease""",
        (lease, task)
    )
    assert cur.fetchone()["lease"] == lease

router = APIRouter()
module.install_lease_routes(router, conn, server_for_token)

app = FastAPI()
app.include_router(router)

client = TestClient(app)

def action(name, revision=1, auth=token,
           server="api-test", lease_id=lease):
    headers = {}
    if auth is not None:
        headers["Authorization"] = "Bearer " + auth

    return client.post(
        f"/v1/servers/{server}/leases/{lease_id}/action",
        json={"revision": revision, "action": name},
        headers=headers
    )

def check(name, response, expected):
    assert response.status_code == expected, (
        name, response.status_code, response.text
    )
    print(f"{name}=PASS")

check("01_MISSING_TOKEN", action("RENEW", auth=None), 401)
check("02_INVALID_TOKEN", action("RENEW", auth="invalid"), 401)
check("03_WRONG_SERVER", action("RENEW", server="other"), 403)
check("04_UNKNOWN_LEASE", action("RENEW", lease_id=uuid.uuid4()), 409)
check("05_STALE_REVISION", action("RENEW", revision=999), 409)
check("06_RENEW", action("RENEW"), 200)
check("07_START", action("RUNNING"), 200)
check("08_UPLOAD", action("UPLOADING"), 200)
check("09_INVALID_ACTION", action("INVALID"), 422)

with conn() as db, db.cursor() as cur:
    cur.execute(
        """UPDATE server_nodes
           SET sharing_enabled=false, sharing_revision=2
           WHERE server_id='api-test'"""
    )

check("10_REVOKED_RENEWAL", action("RENEW"), 409)

with conn() as db, db.cursor() as cur:
    cur.execute(
        """UPDATE server_nodes SET access_token_hash=%s
           WHERE server_id='api-test'""",
        (token_hash(secrets.token_urlsafe(32)),)
    )

check("11_ROTATED_TOKEN", action("RENEW"), 401)

print("API_RUNTIME_TESTS=11_PASS")
