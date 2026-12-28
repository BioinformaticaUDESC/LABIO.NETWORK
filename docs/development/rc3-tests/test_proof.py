import ast, hashlib, re, secrets, unittest
from pathlib import Path
class HTTPException(Exception):
    pass
p=Path(__file__).resolve().parents[1]/'backend/app/server_pairing.py'
nodes=[n for n in ast.parse(p.read_text()).body if isinstance(n,ast.FunctionDef) and n.name in ('_check_pairing_proof','_token_hash')]
ns=dict(hashlib=hashlib,re=re,secrets=secrets,HTTPException=HTTPException)
exec(compile(ast.Module(body=nodes,type_ignores=[]),str(p),'exec'),ns)
class ProofTests(unittest.TestCase):
    def setUp(self):
        self.proof=secrets.token_hex(32)
        self.payload={'proof_hash':hashlib.sha256(self.proof.encode()).hexdigest()}
    def test_valid(self):
        ns['_check_pairing_proof'](self.payload,'Bearer '+self.proof)
    def test_missing(self):
        with self.assertRaises(HTTPException): ns['_check_pairing_proof'](self.payload,None)
    def test_wrong(self):
        with self.assertRaises(HTTPException): ns['_check_pairing_proof'](self.payload,'Bearer '+secrets.token_hex(32))
    def test_legacy(self):
        with self.assertRaises(HTTPException): ns['_check_pairing_proof']({},'Bearer '+self.proof)
    def test_hash_not_secret(self):
        with self.assertRaises(HTTPException): ns['_check_pairing_proof'](self.payload,'Bearer '+self.payload['proof_hash'])
if __name__=='__main__': unittest.main()
