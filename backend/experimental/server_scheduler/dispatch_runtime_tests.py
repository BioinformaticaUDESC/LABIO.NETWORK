import os,sys,uuid,hashlib,secrets
from concurrent.futures import ThreadPoolExecutor
import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.testclient import TestClient
sys.path.insert(0,os.environ['LABIO_TEST_DIR'])
from dispatch_api import install_dispatch_routes
from lease_api import install_lease_routes

def conn(): return psycopg.connect(os.environ['LABIO_TEST_DSN'],row_factory=dict_row)
def digest(t): return hashlib.sha256(t.encode()).hexdigest()
def auth(cur,header):
    if not header or not header.startswith('Bearer '): raise HTTPException(401)
    cur.execute('SELECT * FROM server_nodes WHERE access_token_hash=%s',(digest(header[7:]),))
    row=cur.fetchone()
    if not row: raise HTTPException(401)
    return row
p,o,j,t=[uuid.uuid4() for _ in range(4)]
token=secrets.token_urlsafe(32)
with conn() as db,db.cursor() as c:
    c.execute('INSERT INTO users(id,email,credits) VALUES (%s,%s,0),(%s,%s,0)',(p,'dispatch-p@example.invalid',o,'dispatch-o@example.invalid'))
    c.execute("INSERT INTO scientific_jobs(id,user_id,tool,credits_budget) VALUES (%s,%s,'fastp',0)",(j,p))
    c.execute("INSERT INTO job_tasks(id,scientific_job_id,sequence,tool,reward_credits) VALUES (%s,%s,1,'fastp',0)",(t,j))
    c.execute("INSERT INTO server_nodes(server_id,device_id,owner_user_id,name,access_token_hash,status,last_seen,sharing_enabled,sharing_scope,sharing_revision,sharing_consent_at) VALUES ('dispatch-test','dispatch-device',%s,'Test',%s,'online',clock_timestamp(),true,'network',1,clock_timestamp())",(o,digest(token)))
def plan(cur,server):
    return dict(task_id=t,tool='fastp',resource_class='CPU_SERVER',estimated_units=10,resources={})
r=APIRouter(); install_dispatch_routes(r,conn,auth,plan); install_lease_routes(r,conn,auth)
a=FastAPI(); a.include_router(r)
def dispatch(tok=token,server='dispatch-test'):
    with TestClient(a) as client:
        return client.post(f'/v1/servers/{server}/dispatch',headers={'Authorization':'Bearer '+tok} if tok else {})
assert dispatch(None).status_code==401
assert dispatch('invalid').status_code==401
assert dispatch(server='other').status_code==403
print('AUTHENTICATION=PASS')
assert dispatch().json()=={'assignment':None}
with conn() as db,db.cursor() as c:
    c.execute('SELECT count(*) AS n FROM server_execution_leases'); assert c.fetchone()['n']==0
    c.execute('UPDATE users SET credits=100 WHERE id=%s',(p,))
    c.execute("UPDATE server_nodes SET sharing_enabled=false WHERE server_id='dispatch-test'")
assert dispatch().json()=={'assignment':None}
with conn() as db,db.cursor() as c:
    c.execute("UPDATE server_nodes SET sharing_enabled=true,last_seen=clock_timestamp() WHERE server_id='dispatch-test'")
print('INSUFFICIENT_FUNDS_AND_CONSENT=PASS')
with ThreadPoolExecutor(max_workers=8) as pool:
    responses=list(pool.map(lambda _:dispatch(),range(16)))
assert all(x.status_code==200 for x in responses),[(x.status_code,x.text) for x in responses]
assignments=[x.json()['assignment'] for x in responses if x.json()['assignment'] is not None]
assert len(assignments)==1,assignments
lease=assignments[0]['lease_id']
with conn() as db,db.cursor() as c:
    c.execute('SELECT credits FROM users WHERE id=%s',(p,)); assert c.fetchone()['credits']==96
    c.execute('SELECT count(*) AS n FROM credit_transactions WHERE task_id=%s',(t,)); assert c.fetchone()['n']==1
    c.execute('SELECT count(*) AS n FROM server_execution_leases'); assert c.fetchone()['n']==1
print('CONCURRENT_DISPATCH_16=PASS')
with TestClient(a) as client:
    for action in ('RENEW','RUNNING','FAILED'):
        response=client.post(f'/v1/servers/dispatch-test/leases/{lease}/action',headers={'Authorization':'Bearer '+token},json={'revision':1,'action':action})
        assert response.status_code==200,(action,response.text)
print('LEASE_ACTIONS=PASS')
