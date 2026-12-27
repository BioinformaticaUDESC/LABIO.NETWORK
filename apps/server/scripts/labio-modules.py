#!/usr/bin/env python3
"""Offline module planner. Never installs or advertises execution capability."""
import argparse
import json
import os
from pathlib import Path
import shutil

MODULES = {
    'essential': {'quality-control', 'sequence-utils', 'genome-toolkit'},
    'genomics': {'search-alignment', 'read-mapping', 'assembly', 'assembly-qc', 'variant-calling', 'variant-annotation', 'annotation', 'annotation-search'},
    'metagenomics': {'metagenomics'},
    'phylogeny': {'phylogeny', 'evolution'},
    'rnaseq': {'rnaseq'},
    'molecular': {'docking', 'docking-ai', 'cheminformatics', 'molecular-dynamics'},
    'ai': {'ai-inference'},
    'workflow': {'programming', 'workflow'},
}

def plan(manifest, modules, custom=(), profile='compute', lookup=shutil.which):
    tools = manifest['tools']
    ids = [t['id'] for t in tools]
    if len(set(ids)) != len(ids):
        raise ValueError('duplicate tool IDs')
    if set(modules) - (set(MODULES) | {'all'}) or set(custom) - set(ids):
        raise ValueError('unknown module or tool')
    categories = set().union(*(MODULES[m] for m in modules if m != 'all'))
    result = []
    for t in tools:
        selected = profile != 'storage' and ('all' in modules or t['category'] in categories or t['id'] in custom)
        path = next((p for exe in t.get('executables', []) if (p := lookup(exe))), None)
        image = t.get('container', {}).get('image', '')
        result.append({'id': t['id'], 'category': t['category'], 'selected': selected, 'enabled_in_catalog': t['enabled'], 'host_path': path, 'container_source': image or None, 'installation_state': 'not_selected' if not selected else 'disabled' if not t['enabled'] else 'source_configured' if image else 'source_required', 'execution_ready': False})
    return {'profile': profile, 'modules': list(modules), 'tools': result, 'selected_count': sum(t['selected'] for t in result), 'execution_ready_count': 0}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--manifest', type=Path, default=Path(__file__).resolve().parent.parent / 'configs/tools.json')
    p.add_argument('--profile', choices=['compute','storage','full'], default='compute')
    p.add_argument('--module', action='append', choices=[*MODULES,'all'], default=[])
    p.add_argument('--tool', action='append', default=[])
    p.add_argument('--output', type=Path)
    a = p.parse_args()
    result = plan(json.loads(a.manifest.read_text()), a.module, a.tool, a.profile)
    payload = json.dumps(result, indent=2) + '\n'
    if a.output:
        fd = os.open(a.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as f: f.write(payload)
    else: print(payload, end='')

if __name__ == '__main__': main()
