import importlib.util
import json
from pathlib import Path
import unittest
spec = importlib.util.spec_from_file_location('modules', Path(__file__).with_name('labio-modules.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
manifest = json.loads((Path(__file__).parent.parent/'configs/tools.json').read_text())
class TestModules(unittest.TestCase):
    def test_all(self):
        r=m.plan(manifest,['all'],lookup=lambda _: None)
        self.assertEqual(r['selected_count'],len(manifest['tools']))
        self.assertEqual(r['execution_ready_count'],0)
    def test_storage(self):
        self.assertEqual(m.plan(manifest,['all'],profile='storage')['selected_count'],0)
    def test_essential(self):
        r=m.plan(manifest,['essential'],lookup=lambda _: '/fake/tool')
        self.assertTrue(next(t for t in r['tools'] if t['id']=='fastp')['selected'])
        self.assertFalse(any(t['execution_ready'] for t in r['tools']))
    def test_custom(self):
        self.assertEqual(m.plan(manifest,[],['fastp'])['selected_count'],1)
    def test_unknown(self):
        with self.assertRaises(ValueError): m.plan(manifest,['unknown'])
    def test_coverage(self):
        self.assertEqual(set(t['category'] for t in manifest['tools']),set().union(*m.MODULES.values()))
if __name__=='__main__': unittest.main()
