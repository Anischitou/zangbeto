"""Exercise the V0.13 mobile controls and course in Chromium with Playwright."""
import argparse
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright
from verify import open_game, state, compact, key, gl_error


def test(browser, profile, url, evidence):
    context, page, errors = open_game(browser, profile, url, 'v013', scripted=True)
    touch = context.new_cdp_session(page)

    def advance(ms=100):
        page.clock.fast_forward(ms)
        return state(page)

    def until(predicate, limit=205):
        for _ in range(limit):
            current = advance()
            if predicate(current):
                return current
        raise AssertionError(compact(current))

    def distance(metres):
        current = until(lambda s: s['dist'] >= metres or s['mode'] == 'over')
        assert current['mode'] == 'run', compact(current)
        return current

    def swipe(dx, dy):
        for name, points in (('touchStart', [{'x': 184, 'y': 510}]),
                             ('touchMove', [{'x': 184 + dx, 'y': 510 + dy}]),
                             ('touchEnd', [])):
            touch.send('Input.dispatchTouchEvent', {'type': name, 'touchPoints': points})

    def button(selector):
        page.locator(selector).tap()

    def reset_from_pause():
        button('#pause')
        assert state(page)['mode'] == 'pause'
        before = state(page)['dist']
        assert advance(1000)['dist'] == before
        button('#again')
        assert distance(before + .4)['mode'] == 'run'
        button('#pause')
        button('#home')
        assert page.locator('#menu').is_visible()
        button('#play')
        assert state(page)['dist'] == 0

    def shot(name):
        page.screenshot(path=evidence / (name + '.png'), scale='css')

    diagnostics = page.evaluate('window.beninDiagnostics')
    assert diagnostics['bones'] == 28 and diagnostics['clothPoses'] == 25
    assert diagnostics['guardianClip'] == 'Raphia'
    assert set(diagnostics['clips']) == {'course', 'saut', 'glissade'}
    shot('01-menu')
    button('#play')
    swipe(-77, 0)
    moved = until(lambda s: s['px'] < -1.65, limit=12)
    assert moved['lane'] == -1 and -1.8 < moved['camTrack'] < -.1, compact(moved)
    swipe(77, 0)
    advance()
    swipe(77, 0)
    moved = until(lambda s: s['px'] > 1.65, limit=12)
    assert moved['lane'] == 1 and moved['runnerLean'] < 0, compact(moved)
    swipe(0, -75)
    leap = until(lambda s: s['air'] > .83, limit=10)
    assert leap['animation']['clip'] == 'saut' and leap['animation']['blend'] > .85
    until(lambda s: not s['jump'], limit=10)
    swipe(0, 75)
    slide = until(lambda s: s['animation']['clip'] == 'glissade' and .4 < s['slide'] < .66, limit=12)
    assert slide['animation']['blend'] > .85
    reset_from_pause()

    gaps = []
    early = distance(5.6)
    gaps.append(early['guardGap'])
    assert early['coins'] == 1
    assert abs(early['animation']['phase'] - (early['dist'] % diagnostics['stride']) / diagnostics['stride']) < 1e-9
    shot('02-course')
    five = distance(13.4)
    assert five['coins'] == 5, compact(five)
    gaps.append(five['guardGap'])
    distance(16.25)
    key(page, 'ArrowUp')
    leap = distance(18.85)
    assert leap['air'] > .72 and leap['stumble'] == 0, compact(leap)
    shot('03-impulsion')
    key(page, 'ArrowRight')
    power = distance(25.6)
    assert power['shield'] > 5 and power['lane'] == 1, compact(power)
    key(page, 'ArrowLeft')
    distance(29.55)
    key(page, 'ArrowDown')
    slide = distance(31.55)
    assert .27 < slide['slide'] < .85, compact(slide)
    shot('04-glissade')
    assert distance(33)['stumble'] == 0
    approach = distance(39.3)
    assert 'Ravin' in page.locator('#notice').inner_text()
    shot('05-ravin')
    distance(40.35)
    key(page, 'ArrowUp')
    jump_pit = distance(43.75)
    assert jump_pit['air'] > .70, compact(jump_pit)
    shot('06-saut-ravin')
    gaps.append(distance(46)['guardGap'])
    distance(76.1)
    key(page, 'ArrowDown')
    distance(80.4)
    distance(89.85)
    key(page, 'ArrowUp')
    finish = distance(100)
    assert finish['stumble'] == 0 and finish['coins'] > 10, compact(finish)
    assert max(gaps) - min(gaps) > .35, gaps
    assert gl_error(page) == 0 and not errors, errors
    shot('07-100m')

    reset_from_pause()
    key(page, 'ArrowLeft')
    near = distance(16)
    assert near['stumble'] > 0 and near['guardGap'] < 2.7, compact(near)
    key(page, 'ArrowRight')
    catch = until(lambda s: s['mode'] == 'over', limit=70)
    assert 'rattrapée' in page.locator('#msg').inner_text(), compact(catch)
    shot('08-poursuite')
    button('#again')
    assert state(page)['dist'] == 0
    distance(16.25)
    key(page, 'ArrowUp')
    distance(29.55)
    key(page, 'ArrowDown')
    falling = until(lambda s: s['fallY'] < -.4, limit=45)
    assert falling['mode'] == 'fall' and 42 < falling['dist'] < 45, compact(falling)
    drowned = until(lambda s: s['mode'] == 'over', limit=9)
    assert 'ravin' in page.locator('#msg').inner_text(), compact(drowned)
    assert gl_error(page) == 0 and not errors, errors

    button('#again')
    distance(3)
    button('#fps')
    assert 'p95' in page.locator('#perfReadout').inner_text()
    button('#fps')
    assert page.locator('#perfReadout').is_hidden()
    assert not errors, errors
    page.evaluate("document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
    page.clock.run_for(100)
    assert page.get_by_text('Contexte WebGL perdu', exact=False).is_visible()
    context.close()

    missing = browser.new_page(**profile)
    missing.route('**/assets/laterite.webp', lambda route: route.fulfill(status=404))
    missing.goto(url + '/v013/')
    missing.wait_for_function('window.beninDiagnostics?.ready === false')
    assert missing.locator('#play').is_disabled()
    assert 'laterite.webp' in missing.locator('#loadState').inner_text()
    missing.unroute_all()
    missing.reload()
    missing.wait_for_function('window.beninDiagnostics?.ready === true')
    assert missing.locator('#play').is_enabled()
    missing.context.close()

    result = {
        'browser': browser.version, 'profile': 'iPhone 13', 'viewport_css': profile['viewport'],
        'touch': ['gauche', 'droite', 'saut', 'glissade'],
        'course': compact(finish), 'guard_gaps_m': gaps,
        'fall_m': drowned['dist'], 'catch_m': catch['dist'],
        'pause_reprise_rejouer': True, 'protection': power['shield'],
        'fps_hud_and_context_loss': True, 'missing_texture_recovery': True,
        'webgl_error': 0, 'diagnostics': diagnostics, 'js_network_errors_before_context_loss': [],
    }
    (evidence / 'tests-chromium.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('evidence', type=Path)
    parser.add_argument('--url', default='http://127.0.0.1:3003')
    args = parser.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        test(browser, playwright.devices['iPhone 13'], args.url.rstrip('/'), args.evidence)
        browser.close()
