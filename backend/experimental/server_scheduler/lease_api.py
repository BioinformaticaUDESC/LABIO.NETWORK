"""Experimental authenticated lease control; no dispatch or completion."""
from uuid import UUID
from typing import Literal
from fastapi import Header, HTTPException
from pydantic import BaseModel, Field

class LeaseAction(BaseModel):
    revision: int = Field(gt=0, le=9223372036854775807)
    action: Literal['RENEW', 'RUNNING', 'UPLOADING', 'FAILED']

def install_lease_routes(router, conn, server_for_token):
    @router.post('/v1/servers/{server_id}/leases/{lease_id}/action')
    def action(server_id: str, lease_id: UUID, body: LeaseAction,
               authorization: str | None = Header(default=None)):
        with conn() as db, db.cursor() as cur:
            server = server_for_token(cur, authorization)
            if server['server_id'] != server_id:
                raise HTTPException(403, 'Server identity mismatch')
            # Lock and recheck token after possible concurrent rotation.
            cur.execute('SELECT access_token_hash FROM server_nodes WHERE server_id=%s FOR UPDATE', (server_id,))
            current = cur.fetchone()
            if not current or current['access_token_hash'] != server['access_token_hash']:
                raise HTTPException(401, 'Server authorization changed')
            cur.execute('SELECT integrated_lease_action(%s,%s,%s,%s) AS accepted',
                        (lease_id, server_id, body.revision, body.action))
            if not cur.fetchone()['accepted']:
                raise HTTPException(409, 'Lease rejected or expired')
        return {'accepted': True}
