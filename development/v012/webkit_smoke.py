"""WebKitGTK check in a 390×664 window. Use Debian's Python GI and a display."""
import argparse
import json
from pathlib import Path
import time

import gi
gi.require_version('Gtk', '3.0')
gi.require_version('Gdk', '3.0')
gi.require_version('WebKit2', '4.1')
from gi.repository import Gdk, GLib, Gtk, WebKit2  # noqa: E402


IPHONE_USER_AGENT = ('Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) '
                     'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1')


def run(args):
    window = Gtk.Window()
    window.set_default_size(390, 664)
    content = WebKit2.UserContentManager()
    content.add_script(WebKit2.UserScript.new(
        """window.testErrors=[];
        addEventListener('error', e => testErrors.push(e.message || e.target.src || 'load error'));
        addEventListener('unhandledrejection', e => testErrors.push(String(e.reason)));""",
        WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None,
    ))
    view = WebKit2.WebView.new_with_user_content_manager(content)
    view.get_settings().set_user_agent(IPHONE_USER_AGENT)
    view.get_settings().set_enable_write_console_messages_to_stdout(True)
    window.add(view)
    window.show_all()
    state = {'loaded': False, 'played': False, 'done': False, 'failed': False}
    deadline = time.monotonic() + 75

    def complete(info):
        if state['done']:
            return
        state['done'] = True
        state['failed'] = not info['ok']
        print(json.dumps(info, ensure_ascii=False, indent=2), flush=True)
        if args.screenshot and info['ok']:
            width, height = window.get_size()
            pixbuf = Gdk.pixbuf_get_from_window(window.get_window(), 0, 0, width, height)
            state['failed'] = not pixbuf or not pixbuf.savev(str(args.screenshot), 'png', [], [])
        Gtk.main_quit()

    def receive(widget, result, _):
        try:
            text = widget.evaluate_javascript_finish(result).to_string()
            info = json.loads(text)
        except (GLib.Error, ValueError):
            return
        diag = info.get('diag')
        if not diag:
            return
        versions = {}
        for label, getter in (('major', WebKit2.get_major_version), ('minor', WebKit2.get_minor_version),
                              ('micro', WebKit2.get_micro_version)):
            versions[label] = getter()
        info['webkitgtk'] = versions
        if not diag.get('ready'):
            complete({**info, 'ok': False})
        elif not state['played']:
            state['played'] = True
            view.evaluate_javascript("document.querySelector('#play').click()", -1, None, None, None, None, None)
        elif info.get('dist', 0) > 5:
            complete({**info, 'ok': info['gl'] == 0 and not info['errors'] and info['bones'] == 28})

    def tick():
        if time.monotonic() > deadline:
            complete({'ok': False, 'stage': state, 'error': 'timeout'})
            return False
        if state['loaded'] and not state['done']:
            script = """JSON.stringify({
                diag: window.beninDiagnostics,
                bones: window.beninDiagnostics?.bones,
                dist: window.beninState?.dist,
                gl: document.querySelector('#view')?.getContext('webgl2')?.getError(),
                viewport: [innerWidth, innerHeight],
                errors: window.testErrors,
            })"""
            view.evaluate_javascript(script, -1, None, None, None, receive, None)
        return not state['done']

    def loaded(_view, event):
        if event == WebKit2.LoadEvent.FINISHED:
            state['loaded'] = True
    view.connect('load-changed', loaded)
    view.load_uri(args.url)
    GLib.timeout_add(350, tick)
    Gtk.main()
    if state['failed']:
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:3000/v012/')
    parser.add_argument('--screenshot', type=Path)
    run(parser.parse_args())
