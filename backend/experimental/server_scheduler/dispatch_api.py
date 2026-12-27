"""Opt-in experimental dispatch; trusted planner required, no execution payload."""
from uuid import uuid4
from decimal import Decimal
from fastapi import Header, HTTPException
from psycopg.types.json import Jsonb


def install_dispatch_routes(router, conn, server_for_token, trusted_plan):
    @router.post('/v1/servers/{server_id}/dispatch')
    def dispatch(server_id: str, authorization: str | None = Header(default=None)):
        with conn() as db, db.cursor() as cur:
            server = server_for_token(cur, authorization)
            if server['server_id'] != server_id:
                raise HTTPException(403, 'Server identity mismatch')
            cur.execute('SELECT * FROM server_nodes WHERE server_id=%s FOR UPDATE', (server_id,))
            current = cur.fetchone()
            if not current or current['access_token_hash'] != server['access_token_hash']:
                raise HTTPException(401, 'Server authorization changed')
            # Do not issue a second lease while this pilot has outstanding work.
            cur.execute("SELECT 1 FROM server_execution_leases WHERE server_id=%s AND state IN ('LEASED','RUNNING','UPLOADING')", (server_id,))
            if cur.fetchone():
                return {'assignment': None}
            plan = trusted_plan(cur, current)
            if plan is None:
                return {'assignment': None}
            # Only CPU fastp is supported in this pilot. Planner must validate
            # hardware, local policy, input ownership and estimate independently.
            if plan['resource_class'] != 'CPU_SERVER' or plan['tool'] != 'fastp':
                raise HTTPException(409, 'Unsupported pilot plan')
            cur.execute('SELECT t.tool,j.user_id FROM job_tasks t JOIN scientific_jobs j ON j.id=t.scientific_job_id WHERE t.id=%s', (plan['task_id'],))
            task = cur.fetchone()
            if not task or task['tool'] != 'fastp':
                raise HTTPException(409, 'Invalid pilot task')
            lease, reservation = uuid4(), uuid4()
            cur.execute('SELECT labio_admit_paid_task(%s,%s,%s,%s,%s,%s,%s,%s,%s) AS lease',
                        (lease, plan['task_id'], server_id, current['sharing_revision'], reservation,
                         task['user_id'], 'CPU_SERVER', Decimal(str(plan['estimated_units'])), Jsonb(plan['resources'])))
            if cur.fetchone()['lease'] != lease:
                return {'assignment': None}
            return {'assignment': {'lease_id': str(lease), 'task_id': str(plan['task_id']),
                                   'revision': current['sharing_revision'], 'tool': 'fastp'}}
