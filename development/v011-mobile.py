"""Run with Python Playwright and Chromium against a local static server."""
import argparse
import json
import math
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright


def run(playwright, args):
    browser = playwright.chromium.launch(
        executable_path=shutil.which('chromium') or None,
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
    url = f"{args.url.rstrip('/')}/{args.version}/"
    page.goto(url)
    page.wait_for_function('window.beninDiagnostics?.ready === true')
    assert page.locator('#play').is_enabled()
    page.locator('#play').tap()
    touch = context.new_cdp_session(page)

    def wait(condition):
        page.wait_for_function(condition, timeout=75000)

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

    def timed_course():
        # Inject key events at simulation distances so software GPU and video
        # encoding latency cannot move a jump beyond the collision window.
        page.evaluate("""() => {
            const actions = [
                [17.65, 'ArrowUp'], [20.8, 'ArrowRight'],
                [25, 'ArrowLeft'], [25.5, 'ArrowLeft'], [29, 'ArrowDown'],
                [36, 'ArrowRight'], [39.45, 'ArrowUp'], [90.4, 'ArrowUp'],
            ];
            function tick() {
                const state = window.beninState;
                if (state.mode === 'over' || !actions.length) return;
                if (state.mode === 'run' && state.dist >= actions[0][0]) {
                    const [, key] = actions.shift();
                    window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
                }
                requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        }""")

    def gl_error():
        return page.evaluate("""() => {
            const canvas = document.querySelector('#view');
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            return gl.isContextLost() ? -1 : gl.getError();
        }""")

    # Exercise trusted CDP touch on all gesture axes before the timed run.
    lane(-1)
    lane(1)
    swipe(0, -78)
    wait('window.beninState.jump > 0')
    if args.version == 'v012':
        wait("window.beninState.animation?.clip === 'saut' && window.beninState.animation.blend > .4")
    wait('window.beninState.jump === 0')
    swipe(0, 78)
    wait('window.beninState.slide > 0')
    if args.version == 'v012':
        wait("window.beninState.animation?.clip === 'glissade' && window.beninState.animation.blend > .4")
    page.locator('#pause').tap()
    page.locator('#home').tap()
    page.locator('#play').tap()
    timed_course()

    distance(2)
    if args.version == 'v012':
        assert page.evaluate('window.beninDiagnostics.bones') == 20
        assert state()['animation']['clip'] == 'course'
    page.screenshot(path=args.evidence / '01-course.png', scale='css')
    distance(13.5)
    assert state()['coins'] == 5, state()
    distance(19.6)
    assert state()['stumble'] == 0, state()
    distance(24.2)
    assert state()['shield'] > 0, state()
    distance(39.6)
    assert 'Ravin' in page.locator('#notice').inner_text()
    page.screenshot(path=args.evidence / '02-ravin.png', scale='css')
    distance(43)

    page.locator('#pause').tap()
    wait('window.beninState.mode === "pause"')
    before = state()['dist']
    page.wait_for_timeout(500)
    assert state()['dist'] == before
    page.locator('#again').tap()
    wait('window.beninState.mode === "run"')

    distance(100)
    at_finish = state()
    assert at_finish['coins'] >= 5 and at_finish['stumble'] == 0, at_finish
    assert math.isfinite(at_finish['camTrack']) and gl_error() == 0
    assert not errors, errors
    page.screenshot(path=args.evidence / '03-100-metres.png', scale='css')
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

    missing = browser.new_page(**device)
    missing.route('**/assets/laterite.webp', lambda route: route.fulfill(status=404))
    missing.goto(url)
    missing.wait_for_function('window.beninDiagnostics?.ready === false')
    assert missing.locator('#play').is_disabled() and 'laterite.webp' in missing.locator('#loadState').inner_text()
    missing.unroute_all()
    missing.reload()
    missing.wait_for_function('window.beninDiagnostics?.ready === true')
    missing.evaluate("""() => {
        const canvas = document.querySelector('#view');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        gl.getExtension('WEBGL_lose_context').loseContext();
    }""")
    missing.wait_for_function('window.beninDiagnostics?.ready === false')
    assert missing.locator('#play').is_disabled() and 'WebGL' in missing.locator('#loadState').inner_text()
    result['missing_texture_and_context_loss'] = 'passed'
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--version', choices=['v011', 'v012'], default='v011')
    parser.add_argument('--url', default='http://127.0.0.1:8000')
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--video', action='store_true')
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        run(playwright, args)
