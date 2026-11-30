"""Run with Python Playwright and Chromium against a local static server."""
import argparse
import json
import math
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright


def run(playwright, args):
    browser = playwright.chromium.launch(
        executable_path=shutil.which('chromium'),
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    )
    device = playwright.devices['iPhone 13']
    options = {}
    if args.video:
        options = {'record_video_dir': str(args.evidence), 'record_video_size': device['viewport']}
    context = browser.new_context(**device, **options)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    page.on('requestfailed', lambda request: errors.append(request.url + ' ' + str(request.failure)))
    page.on('response', lambda response: errors.append(f'{response.status} {response.url}')
            if response.status >= 400 else None)
    url = args.url.rstrip('/') + '/v011/'
    page.goto(url)
    page.wait_for_function('window.beninDiagnostics?.ready === true')
    assert page.locator('#play').is_enabled()
    page.locator('#play').tap()
    touch = context.new_cdp_session(page)

    def wait(condition):
        page.wait_for_function(condition, timeout=20000)

    def state():
        return page.evaluate('window.beninState')

    def distance(meters):
        wait(f'window.beninState.dist >= {meters} || window.beninState.mode === "over"')
        assert state()['mode'] == 'run', state()

    def swipe(dx, dy):
        for kind, points in [('touchStart', [{'x': 175, 'y': 390}]),
                             ('touchMove', [{'x': 175 + dx, 'y': 390 + dy}]),
                             ('touchEnd', [])]:
            touch.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})

    def lane(target):
        while state()['lane'] != target:
            current = state()['lane']
            step = 1 if target > current else -1
            swipe(74 * step, 0)
            wait(f'window.beninState.lane === {current + step}')
        wait(f'Math.abs(window.beninState.px - {target * 1.9}) < .20')
        assert abs(state()['camTrack'] - target * 1.9 * .86) < .4

    def jump():
        swipe(0, -78)
        wait('window.beninState.jump > 0')
        wait('window.beninState.jump === 0')

    def gl_error():
        return page.evaluate("""() => {
            const gl = document.querySelector('#view').getContext('webgl');
            return gl.isContextLost() ? -1 : gl.getError();
        }""")

    distance(2)
    page.screenshot(path=args.evidence / '01-course.png')
    distance(13.5)
    assert state()['coins'] == 5, state()
    distance(17.65)
    jump()
    distance(20)
    assert state()['stumble'] == 0, state()
    lane(1)
    distance(24.2)
    assert state()['shield'] > 0, state()
    lane(-1)
    swipe(0, 78)
    wait('window.beninState.slide > 0')
    wait('window.beninState.slide === 0')
    lane(0)

    distance(39.4)
    assert 'Ravin' in page.locator('#notice').inner_text()
    swipe(0, -78)
    wait('window.beninState.jump > 0')
    page.screenshot(path=args.evidence / '02-ravin.png')
    distance(43)

    page.locator('#pause').tap()
    wait('window.beninState.mode === "pause"')
    before = state()['dist']
    page.wait_for_timeout(500)
    assert state()['dist'] == before
    page.locator('#again').tap()
    wait('window.beninState.mode === "run"')

    distance(91.15 - .8)
    jump()
    distance(100)
    at_finish = state()
    assert at_finish['coins'] >= 5 and at_finish['stumble'] == 0, at_finish
    assert math.isfinite(at_finish['camTrack']) and gl_error() == 0
    assert not errors, errors
    page.screenshot(path=args.evidence / '03-100-metres.png')
    page.locator('#pause').tap()
    page.locator('#home').tap()
    wait('window.beninState.mode === "menu"')

    page.locator('#play').tap()
    distance(1)
    assert state()['dist'] < 2 and state()['coins'] == 0, state()
    wait('window.beninState.mode === "over"')
    assert 'ravin' in page.locator('#msg').inner_text()
    page.locator('#again').tap()
    wait('window.beninState.mode === "run" && window.beninState.dist < 2')
    assert not errors and gl_error() == 0, errors
    result = {'chromium': browser.version, 'device': 'iPhone 13', 'distance': at_finish['dist'],
              'coins': at_finish['coins'], 'score': at_finish['score'],
              'runtime_errors': errors, 'webgl_error': gl_error(),
              'diagnostics': page.evaluate('window.beninDiagnostics')}
    video = page.video
    context.close()
    if video:
        video.save_as(args.evidence / 'gameplay.webm')
        video.delete()

    if not args.video:
        missing = browser.new_page(**device)
        missing.route('**/assets/laterite.webp', lambda route: route.fulfill(status=404))
        missing.goto(url)
        missing.wait_for_function('window.beninDiagnostics?.ready === false')
        assert missing.locator('#play').is_disabled() and 'laterite.webp' in missing.locator('#loadState').inner_text()
        missing.unroute_all()
        missing.reload()
        missing.wait_for_function('window.beninDiagnostics?.ready === true')
        missing.evaluate("""() => document.querySelector('#view').getContext('webgl')
            .getExtension('WEBGL_lose_context').loseContext()""")
        missing.wait_for_function('window.beninDiagnostics?.ready === false')
        assert missing.locator('#play').is_disabled() and 'WebGL' in missing.locator('#loadState').inner_text()
        result['missing_texture_and_context_loss'] = 'passed'
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:8000')
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--video', action='store_true')
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        run(playwright, args)
