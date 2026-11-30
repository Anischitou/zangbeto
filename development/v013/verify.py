"""Replay identical checkpoints, or benchmark real frame intervals, on both browser builds."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
from statistics import median

from playwright.sync_api import sync_playwright


VERSIONS = ('v012', 'v013')
CAPTURE_CUES = {
    'v012': ((17.15,'ArrowUp'), (21.4,'ArrowRight'), (25.6,'ArrowLeft'),
             (28.95,'ArrowDown'), (39.4,'ArrowUp')),
    'v013': ((16.25,'ArrowUp'), (21.4,'ArrowRight'), (25.6,'ArrowLeft'),
             (29.55,'ArrowDown'), (40.25,'ArrowUp')),
}
CHECKPOINTS = ((5.65, 5.65), (10.8, 10.8), (18.5, 18.5), (31.0, 31.5), (39.1, 40.2), (41.15, 43.7))


def open_game(browser, profile, url, version, scripted=False):
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda event: errors.append(event.text) if event.type == 'error' else None)
    page.on('requestfailed', lambda request: errors.append(f'{request.failure}: {request.url}'))
    page.on('response', lambda response: errors.append(f'{response.status}: {response.url}')
            if response.status >= 400 else None)
    if scripted:
        time = datetime(2026, 1, 1, tzinfo=timezone.utc)
        page.clock.install(time=time)
        page.clock.pause_at(time + timedelta(milliseconds=20))
    page.goto(f'{url}/{version}/?fixed' if version == 'v013' else f'{url}/{version}/')
    for _ in range(180):
        diag = page.evaluate('window.beninDiagnostics')
        if diag:
            assert diag['ready'] and not errors, (diag, errors)
            return context, page, errors
        page.wait_for_timeout(200)
    raise RuntimeError(f'{version}: chargement incomplet {errors}')


def state(page):
    return page.evaluate('window.beninState')


def compact(s):
    return {name: s[name] for name in (
        'dist', 'mode', 'coins', 'lane', 'jump', 'slide', 'shield', 'stumble', 'animation'
    ) if name in s}


def key(page, name):
    page.evaluate("key => document.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))", name)


def gl_error(page):
    return page.evaluate("document.querySelector('#view').getContext('webgl2').getError()")


def capture(browser, profile, url, directory, versions):
    for version in versions:
        context, page, errors = open_game(browser, profile, url, version, scripted=True)
        output = directory / version
        output.mkdir(exist_ok=True)
        page.evaluate("""() => {
          document.querySelector('#play').click();
          document.querySelector('#fps')?.style.setProperty('visibility', 'hidden');
        }""")
        cues = list(CAPTURE_CUES[version])
        checkpoints = [pair[VERSIONS.index(version)] for pair in CHECKPOINTS]
        next_checkpoint = 0
        for index in range(180):
            current = state(page)
            if cues and current['dist'] >= cues[0][0]:
                _, move = cues.pop(0)
                key(page, move)
            page.clock.fast_forward(100)
            current = state(page)
            assert current['mode'] == 'run', (version, compact(current))
            page.screenshot(path=output / f'{index:03}.jpg', type='jpeg', quality=88, scale='css')
            if next_checkpoint < len(checkpoints) and current['dist'] >= checkpoints[next_checkpoint]:
                (output / f'repere-{next_checkpoint + 1}.jpg').write_bytes((output / f'{index:03}.jpg').read_bytes())
                next_checkpoint += 1
            if current['dist'] > 46:
                break
        assert next_checkpoint == len(checkpoints) and not errors and gl_error(page) == 0, (compact(current), errors)
        print(version, 'images', index + 1, compact(current), flush=True)
        context.close()


def benchmark(browser, profile, url, directory, repeats):
    samples = {version: [] for version in VERSIONS}
    for iteration in range(repeats):
        for version in (VERSIONS if iteration % 2 == 0 else VERSIONS[::-1]):
            context, page, errors = open_game(browser, profile, url, version)
            page.evaluate("document.querySelector('#play').click()")
            result = page.evaluate("""() => new Promise(resolve => {
                const resources = performance.getEntriesByType('resource');
                const bytes = resources.reduce((sum, entry) => sum + entry.encodedBodySize, 0);
                const resourcesMs = Math.max(...resources.map(entry => entry.responseEnd));
                const canvas = document.querySelector('#view');
                const gl = canvas.getContext('webgl2');
                const adapter = gl.getExtension('WEBGL_debug_renderer_info');
                const renderer = adapter ? gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL) : null;
                let begin, last;
                const times = [];
                function tick(now) {
                    const state = window.beninState;
                    if (state.dist > .8 && begin === undefined) begin = now;
                    if (begin !== undefined) {
                        if (last !== undefined) times.push(now-last);
                        last = now;
                        if (now-begin >= 6500) {
                            const sorted = times.toSorted((a,b) => a-b);
                            const per = p => sorted[Math.ceil(p * sorted.length) - 1];
                            return resolve({bytes, resourcesMs, canvas: [canvas.width,canvas.height], renderer,
                                frames: times.length, fps: times.length*1000/(now-begin),
                                p50Ms: per(.5), p95Ms: per(.95), rangeEndM: state.dist, gl: gl.getError()});
                        }
                    }
                    requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            })""")
            assert result['gl'] == 0 and not errors, (result, errors)
            samples[version].append(result)
            print(version, result, flush=True)
            context.close()
    result = {
        'browser': browser.version, 'viewport_css': profile['viewport'],
        'dpr': profile['device_scale_factor'], 'samples': samples,
        'median': {v: {metric: median(row[metric] for row in runs)
                       for metric in ('fps', 'p50Ms', 'p95Ms', 'bytes', 'resourcesMs')}
                   for v, runs in samples.items()},
    }
    (directory / 'performance.json').write_text(json.dumps(result, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['benchmark','capture'])
    parser.add_argument('directory', type=Path)
    parser.add_argument('--url', default='http://127.0.0.1:3003')
    parser.add_argument('--version', choices=VERSIONS)
    parser.add_argument('--repeats', type=int, default=3)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        profile = {**p.devices['iPhone 13'], 'device_scale_factor': 1.26}
        parameters = browser, profile, args.url.rstrip('/'), args.directory
        if args.mode == 'benchmark':
            benchmark(*parameters, args.repeats)
        else:
            capture(*parameters, (args.version,) if args.version else VERSIONS)
        browser.close()
