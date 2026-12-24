#!/usr/bin/env python3
"""Packs robot-code/ into js/kit-data.js, so the page can offer it as a download without a server.

Run it after every change in robot-code/:

    python3 tools/build-kit.py

With --check it only reports whether js/kit-data.js is up to date (the tests use that).
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'robot-code'
TARGET = ROOT / 'js' / 'kit-data.js'
PARTS = {'common': 'common', 'v1': 'nextftc-v1', 'v2': 'nextftc-v2'}


def build():
    kit = {}
    for part, folder in PARTS.items():
        base = SOURCE / folder
        kit[part] = {str(f.relative_to(base)): f.read_text('utf-8') for f in sorted(base.rglob('*.java'))}
    kit['license'] = (ROOT / 'LICENSE').read_text('utf-8')
    kit['notices'] = (ROOT / 'THIRD-PARTY-NOTICES.md').read_text('utf-8')
    data = json.dumps(kit, indent=1, ensure_ascii=False)
    return ('/* Generated from robot-code/ by tools/build-kit.py. Change the files there, not here. */\n'
            "(typeof window !== 'undefined' ? window : globalThis).SV.kitData = " + data + ';\n')


def main():
    text = build()
    if '--check' in sys.argv:
        if TARGET.exists() and TARGET.read_text('utf-8') == text:
            print('js/kit-data.js is up to date')
            return 0
        print('js/kit-data.js is out of date: run tools/build-kit.py')
        return 1
    TARGET.write_text(text, 'utf-8')
    print(f'{TARGET.relative_to(ROOT)}: {len(text) // 1024} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
