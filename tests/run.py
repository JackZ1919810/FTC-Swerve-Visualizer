#!/usr/bin/env python3
"""
Runs the tests.

    python3 tests/run.py                      everything this computer has the tools for
    python3 tests/run.py --robot-code DIR     also drives the NextFTC 1 autos with the classes of your own project
                                              (DIR = .../TeamCode/src/main/java). DIR is only read

1. tests/unit.js: the page's own code, in node or in jsc (which is part of macOS).
2. tests/java/: exports autos, compiles them together with robot-code/ and drives them on a simulated robot.
   With NextFTC 1 the robot must be where the page says it is, in every loop. With NextFTC 2 every command ends one
   loop later, so there the path only has to be close.
   This needs a JDK (17 to 23) and the libraries in Gradle's cache: they are there once a robot project that uses
   them was built on this computer.
"""
import argparse
import json
import math
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
JAVA = ROOT / 'tests' / 'java'
GRADLE = pathlib.Path(os.environ.get('GRADLE_USER_HOME', pathlib.Path.home() / '.gradle')) / 'caches/modules-2/files-2.1'
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
LIBRARIES = [
    ('dev.nextftc', 'core', '1.1.0'),
    ('com.pedropathing.ivy', 'core', '1.1.1'),
    ('org.jetbrains.kotlin', 'kotlin-stdlib', '*'),
    ('org.ejml', 'ejml-core', '*'),
    ('org.ejml', 'ejml-ddense', '*'),
    ('org.ejml', 'ejml-simple', '*'),
]
EXPORTS = '--add-exports=java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED'
SAME = 1e-4          # in: Java and JavaScript round the last digit of sin, exp, ... differently
CLOSE = 2.5          # in, NextFTC 2: 20 ms more or less can matter this much in the middle of a fast turn
CLOSE_AT_END = 0.5   # in


def javascript(script, *arguments):
    """Runs a script of this repository and returns the finished process, or None without an engine."""
    if shutil.which('node'):
        command = ['node', script, *arguments]
    elif os.path.exists(JSC):
        command = [JSC, script, '--', *arguments]
    else:
        return None
    return subprocess.run([str(c) for c in command], cwd=ROOT, capture_output=True, text=True)


def exported_cases(*arguments):
    done = javascript('tests/java/cases.js', *arguments)
    if done.returncode or not done.stdout.startswith('['):
        raise RuntimeError((done.stdout + done.stderr)[-2000:])
    return json.loads(done.stdout)


def libraries():
    """The jars, and the names of the ones that are missing."""
    found, missing = [], []
    for group, name, version in LIBRARIES:
        jars = [j for j in sorted(GRADLE.glob(f'{group}/{name}/{version}/*/{name}-*.jar'))
                if j.name == f'{name}-{j.parent.parent.name}.jar']      # not the -sources and -javadoc ones
        if jars:
            found.append(jars[-1])
        else:
            missing.append(f'{group}:{name}')
    return found, missing


def sdk(folder):
    """The classes of the FTC SDK, for code that uses more than the stand-ins in tests/java/stubs."""
    out = []
    for aar in sorted(GRADLE.glob('org.firstinspires.ftc/*/*/*/*.aar')):
        out.append(folder / f'{aar.stem}.jar')
        with zipfile.ZipFile(aar) as archive:
            out[-1].write_bytes(archive.read('classes.jar'))
    return out


def run(command, **options):
    done = subprocess.run([str(c) for c in command], capture_output=True, text=True, **options)
    if done.returncode:
        raise RuntimeError((done.stdout + done.stderr).strip()[:1500])
    return done.stdout


def class_path(entries):
    return os.pathsep.join(str(e) for e in entries)


def compile_java(sources, target, entries, *options):
    target.mkdir(parents=True, exist_ok=True)
    run(['javac', '-nowarn', '-d', target, '-cp', class_path(entries), *options, *sources])


def compare(case, robot):
    """What is wrong with the robot's positions, or '' if nothing is."""
    page = case['trace']
    if not case['steps']:       # nothing to do, so the robot has to stay where it is
        return '' if all(math.dist(r, page[0]) < SAME for r in robot) else 'the robot moved'
    if case['exact']:
        if len(page) != len(robot):
            return f'took {len(robot)} loops, on the page {len(page)}'
        for loop, (a, b) in enumerate(zip(page, robot)):
            if math.hypot(a[0] - b[0], a[1] - b[1]) > SAME or abs(a[2] - b[2]) > SAME:
                return f'loop {loop}: at {b}, on the page {a}'
        return ''
    late = (len(robot) - len(page)) * case['loopMs'] / 1000
    if not -0.1 <= late <= 0.3 + 0.004 * case['loopMs'] * case['steps']:
        return f'took {late:.2f} s longer than on the page'
    for loop, (x, y, _) in enumerate(robot):
        away = min(math.hypot(x - p[0], y - p[1]) for p in page)
        if away > CLOSE:
            return f'loop {loop}: {away:.1f} in away from the path on the page'
    end = math.dist(robot[-1][:2], page[-1][:2])
    return f'ends {end:.1f} in away from the end on the page' if end > CLOSE_AT_END else ''


def java_tests(own_code):
    jars, missing = libraries()
    if not shutil.which('javac') or missing:
        print('Java: skipped, not on this computer: ' + ', '.join(missing or ['a JDK']))
        return True
    if not shutil.which('node') and not os.path.exists(JSC):
        print('Java: skipped, needs node or jsc')
        return True

    with tempfile.TemporaryDirectory() as folder:
        folder = pathlib.Path(folder)
        bench = folder / 'bench'
        compile_java([*(JAVA / 'stubs').rglob('*.java'), *(JAVA / 'bench').rglob('*.java')], bench, jars, EXPORTS)

        jobs = [(case, [bench, *jars], None) for case in exported_cases()]
        if own_code:
            constants = next(own_code.rglob('constants/DrivetrainConstants.java'))
            jobs += [(case, [bench, *jars, *sdk(folder)], own_code) for case in exported_cases(constants)]

        def attempt(job):
            number, (case, entries, sources) = job
            try:
                return drive(case, folder / f'case{number}', entries, sources)
            except RuntimeError as error:
                return str(error)

        good = True
        with ThreadPoolExecutor(max(1, (os.cpu_count() or 2) // 2)) as pool:
            for (case, _, _), message in zip(jobs, pool.map(attempt, enumerate(jobs))):
                print(f'{"FAIL" if message else "ok  "} {case["name"]}' + (f'\n     {message}' if message else ''), flush=True)
                good = good and not message
    return good


def drive(case, here, entries, own_code):
    sources = []
    for file in case['files']:
        path = here / 'src' / file['path']
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(file['text'], encoding='utf-8')
        sources.append(path)
    options = ['-source', '8', '-target', '8', '-Xlint:-options', '-encoding', 'UTF-8']
    if own_code:        # javac compiles the classes the auto needs, and only those
        options += ['-sourcepath', own_code, '-implicit:class']
    compile_java(sources, here / 'classes', entries, *options)

    (here / 'robot.txt').write_text('\n'.join(f'{k} {v}' for k, v in case['numbers'].items()))
    run(['java', EXPORTS, '-cp', class_path([here / 'classes', *entries]), 'harness.Launcher',
         case['opMode'], case['codePackage'], case['robotClass'], here / 'robot.txt', here / 'out.txt'])
    robot = [[float(v) for v in line.split()] for line in (here / 'out.txt').read_text().splitlines()]
    return compare(case, robot)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--robot-code', metavar='DIR', type=pathlib.Path)
    own_code = parser.parse_args().robot_code
    if own_code and not own_code.is_dir():
        parser.error(f'{own_code} is not a folder')

    good = True
    if (ROOT / 'tests/unit.js').exists():
        unit = javascript('tests/unit.js')
        print(unit.stdout.rstrip() + unit.stderr.rstrip() if unit else 'unit.js: skipped, needs node or jsc')
        good = unit is None or (unit.returncode == 0 and 'FAIL' not in unit.stdout)
    in_sync = subprocess.run([sys.executable, ROOT / 'tools/build-kit.py', '--check'])
    good = java_tests(own_code) and good and in_sync.returncode == 0
    print('\nAll good.' if good else '\nSomething is wrong, see above.')
    sys.exit(0 if good else 1)


if __name__ == '__main__':
    main()
