import ast
import unittest
from pathlib import Path

# Exercise the actual pure policy function without external dependencies.
class HTTPException(Exception):
    pass
source = Path(__file__).resolve().parents[1] / 'backend/app/server_pairing.py'
node = next(n for n in ast.parse(source.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == '_policy')
ns = {'HTTPException': HTTPException}
exec(compile(ast.Module(body=[node], type_ignores=[]), str(source), 'exec'), ns)
policy = ns['_policy']
class PolicyTests(unittest.TestCase):
    def test_disabled(self):
        p = policy({'configured':False,'cpu_threads':99,'gpu_enabled':True}, {})
        self.assertFalse(p['configured']); self.assertEqual(p['cpu_threads'],0); self.assertEqual(p['max_concurrent_jobs'],0); self.assertFalse(p['gpu_enabled'])
    def test_legacy(self):
        self.assertTrue(policy({'max_concurrent_jobs':1}, {})['configured'])
    def test_invalid_jobs(self):
        with self.assertRaises(HTTPException): policy({'max_concurrent_jobs':0}, {})
    def test_excess_cpu(self):
        with self.assertRaises(HTTPException): policy({'cpu_threads':3}, {'logical_cpus':2})
if __name__ == '__main__': unittest.main()
