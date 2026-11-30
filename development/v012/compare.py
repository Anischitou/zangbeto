"""Measure both revisions or capture distance-matched browser frames."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
from statistics import median

from playwright.sync_api import sync_playwright


VERSIONS = ('v011', 'v012')
MOVE = {11: 'ArrowUp', 23: 'ArrowDown', 35: 'ArrowRight', 44: 'ArrowLeft'}
STEP = 83


def open_game(browser, profile, url, version, scripted=False):
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda event: errors.append(event.text) if event.type == 'error' else None)
    if scripted:
        instant = datetime(2026, 1, 1, tzinfo=timezone.utc)
        page.clock.install(time=instant)
        page.clock.pause_at(instant + timedelta(milliseconds=50))
    page.goto(f'{url}/{version}/')
    # The clock is paused for capture. Poll on the Python side.
    for _ in range(120):
        diag = page.evaluate('window.beninDiagnostics')
        if diag:
            assert diag['ready'], diag
            break
        page.wait_for_timeout(250)
    else:
        raise RuntimeError(f'{version} did not become ready')
    assert not errors, errors
    assert page.locator('#play').is_enabled()
    return context, page, errors


def benchmark(browser, profile, url, directory):
    samples = {version: [] for version in VERSIONS}
    for _ in range(3):
        for version in VERSIONS:
            context, page, errors = open_game(browser, profile, url, version)
            page.evaluate("document.querySelector('#play').click()")
            data = page.evaluate("""() => new Promise(resolve => {
                const resources = performance.getEntriesByType('resource');
                const bytes = resources.reduce((sum, entry) => sum + entry.encodedBodySize, 0);
                const resourceMs = Math.max(...resources.map(entry => entry.responseEnd));
                const canvas = document.querySelector('#view');
                const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
                const adapter = gl.getExtension('WEBGL_debug_renderer_info');
                const renderer = adapter ? gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL) : 'unavailable';
                let begin, last;
                const times = [];
                function tick(now) {
                    const state = window.beninState;
                    if (state.dist >= 2 && begin === undefined) begin = now;
                    if (begin !== undefined) {
                        if (last !== undefined) times.push(now-last);
                        last = now;
                        if (now-begin >= 6500) {
                            const sorted = times.slice().sort((a,b) => a-b);
                            return resolve({ bytes, resourceMs, width: canvas.width, height: canvas.height, renderer,
                                frames: times.length, fps: times.length*1000/(now-begin),
                                p50_ms: sorted[Math.floor(.5*sorted.length)],
                                p95_ms: sorted[Math.min(sorted.length-1, Math.floor(.95*sorted.length))],
                                end_m: state.dist, gl: gl.getError(), model: window.beninDiagnostics });
                        }
                    }
                    requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            })""")
            assert data['gl'] == 0 and not errors, (data, errors)
            samples[version].append(data)
            print(version, data, flush=True)
            context.close()
    result = {'browser': browser.version, 'profile': profile, 'samples': samples,
              'median': {version: {key: median(row[key] for row in rows)
                                   for key in ('bytes', 'resourceMs', 'fps', 'p50_ms', 'p95_ms')}
                         for version, rows in samples.items()}}
    (directory / 'performance.json').write_text(json.dumps(result, indent=2) + '\n')


def capture(browser, profile, url, directory, selected):
    for version in selected:
        context, page, errors = open_game(browser, profile, url, version, scripted=True)
        frames = directory / version
        frames.mkdir(exist_ok=True)
        page.evaluate("document.querySelector('#play').click()")
        for index in range(55):
            if key := MOVE.get(index):
                page.evaluate("""key => window.dispatchEvent(new KeyboardEvent('keydown', {key}))""", key)
            page.clock.run_for(STEP)
            page.screenshot(path=frames / f'{index:03}.jpg', type='jpeg', quality=90, scale='css')
        state = page.evaluate('window.beninState')
        assert state['mode'] == 'run' and state['dist'] > 13 and not errors, (state, errors)
        print(version, state, flush=True)
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['benchmark', 'capture'])
    parser.add_argument('evidence', type=Path)
    parser.add_argument('--capture-version', choices=VERSIONS)
    parser.add_argument('--url', default='http://127.0.0.1:3000')
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=shutil.which('chromium'),
            args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        )
        parameters = browser, p.devices['iPhone 13'], args.url.rstrip('/'), args.evidence
        if args.mode == 'benchmark':
            benchmark(*parameters)
        else:
            capture(*parameters, (args.capture_version,) if args.capture_version else VERSIONS)
        browser.close()


if __name__ == '__main__':
    main()
