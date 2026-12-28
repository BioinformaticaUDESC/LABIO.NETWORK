"""Run only on disposable PostgreSQL from validate.sh."""
import hashlib, os, secrets, sys, uuid
from pathlib import Path
import psycopg
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from app.server_pairing import create_server_router
DSN=os.environ['LABIO_TEST_DSN']
assert DSN.startswith('postgresql://postgres:') and '@127.0.0.1:' in DSN and DSN.endswith('/labio_test')
owner,other=str(uuid.uuid4()),str(uuid.uuid4())
with psycopg.connect(DSN) as db:
    with db.cursor() as cur:
        for u in (owner,other): cur.execute('INSERT INTO users(id,email) VALUES (%s,%s)',(u,u+'@example.invalid'))
def user(authorization: str|None=Header(default=None)):
    if authorization not in ('Bearer owner','Bearer other'): raise HTTPException(401)
    return owner if authorization=='Bearer owner' else other
app=FastAPI();app.include_router(create_server_router(DSN,user,secrets.token_hex(32)))
c=TestClient(app)
O={'Authorization':'Bearer owner'}; X={'Authorization':'Bearer other'}
def check(name,r,status):
    assert r.status_code==status,(name,r.status_code,status)
    print(name+'=PASS');return r.json()
hw={'hostname':'synthetic','physical_cores':4,'logical_cpus':8,'memory_bytes':8589934592,'storage_free_bytes':10737418240,'gpus':[]}
def start():
    dev='test-'+secrets.token_hex(12);proof=secrets.token_hex(32);p={'device_id':dev,'agent_version':'0.6.0-rc3-connected','hardware':hw,'resource_policy':{'configured':False}}
    check('LEGACY_START_DENIED',c.post('/v1/servers/register/start',json=p),422)
    p['proof_hash']=hashlib.sha256(proof.encode()).hexdigest()
    code=check('REGISTER_START',c.post('/v1/servers/register/start',json=p),200)['pairing_code']
    return dev,proof,code
D,P,C=start(); H={'Authorization':'Bearer '+P}; Q={'device_id':D,'pairing_code':C}
path='/v1/servers/register/status'; auth=f'/v1/pairing/{C}/authorize'
check('PENDING_PROOF_REQUIRED',c.get(path,params=Q),401)
check('PENDING_WITH_PROOF',c.get(path,params=Q,headers=H),200)
info=check('PAIRING_INFO',c.get(f'/v1/pairing/{C}',headers=O),200);assert 'proof_hash' not in info and P not in str(info)
check('PAIRING_AUTH_REQUIRED',c.get(f'/v1/pairing/{C}'),401)
body={'name':'RC3 synthetic','mode':'personal','resource_policy':{'configured':True,'cpu_threads':4,'max_concurrent_jobs':1}}
sid=check('AUTHORIZE',c.post(auth,headers=O,json=body),200)['server_id']
check('CROSS_ACCOUNT_AUTHORIZE_DENIED',c.post(auth,headers=X,json=body),403)
check('NO_PROOF_DENIED',c.get(path,params=Q),401)
check('WRONG_PROOF_DENIED',c.get(path,params=Q,headers={'Authorization':'Bearer '+secrets.token_hex(32)}),401)
check('HASH_AS_PROOF_DENIED',c.get(path,params=Q,headers={'Authorization':'Bearer '+hashlib.sha256(P.encode()).hexdigest()}),401)
r=c.get(path,params=Q,headers=H);assert r.headers['cache-control']=='no-store';cred=check('VALID_PROOF',r,200);assert cred['status']=='authorized' and not cred['resource_policy']['configured']
T={'Authorization':'Bearer '+cred['access_token']}; hb={'server_id':sid,'device_id':D,'agent_version':'untrusted-version','hardware':hw,'resource_policy':{'configured':True},'status':'online'}
assert not check('HEARTBEAT',c.post('/v1/servers/heartbeat',headers=T,json=hb),200)['resource_policy']['configured']
rows=check('OWNER_LIST',c.get('/v1/me/servers',headers=O),200);assert len(rows)==1 and rows[0]['status']=='online' and rows[0]['agent_version'].endswith('-connected') and not rows[0]['resource_policy']['configured']
assert check('REMOTE_JOBS_DISABLED',c.get(f'/v1/servers/{sid}/jobs',headers=T),200)==[]
check('CROSS_ACCOUNT_READ_DENIED',c.get(f'/v1/me/servers/{sid}',headers=X),404)
check('CROSS_ACCOUNT_REVOKE_DENIED',c.delete(f'/v1/me/servers/{sid}',headers=X),404)
check('REVOKE',c.delete(f'/v1/me/servers/{sid}',headers=O),200)
check('REVOKED_HEARTBEAT_DENIED',c.post('/v1/servers/heartbeat',headers=T,json=hb),401)
assert 'access_token' not in check('REVOKED_PROOF_NO_TOKEN',c.get(path,params=Q,headers=H),200)
D,P,C=start();Q={'device_id':D,'pairing_code':C};H={'Authorization':'Bearer '+P}
check('AUTHORIZE_EXPIRY_TEST',c.post(f'/v1/pairing/{C}/authorize',headers=O,json=body),200)
with psycopg.connect(DSN) as db: db.execute("UPDATE server_pairings SET expires_at=NOW()-INTERVAL '1 second' WHERE pairing_code=%s",(C,))
assert check('EXPIRED_AUTHORIZED_NO_TOKEN',c.get(path,params=Q,headers=H),200)=={'status':'expired'}
print('SECURE_PAIRING_RUNTIME=PASS')
