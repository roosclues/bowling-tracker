"""Run the scoring tests and the end-to-end test in headless Microsoft Edge.

Usage (from the project folder):
    python tests/run_tests.py          the tests
    python tests/run_tests.py --perf   how fast each screen opens with 500 made-up games

You can also serve the folder (python -m http.server) and open tests/test.html or
tests/e2e.html in a browser; e2e.html?stop=<step> freezes the app at a step to look at it.
"""
import http.server
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EDGE_PATHS = [
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]


def find_browser():
    for p in EDGE_PATHS:
        if p.exists():
            return str(p)
    for name in ("msedge", "google-chrome", "chromium", "chrome"):
        found = shutil.which(name)
        if found:
            return found
    sys.exit("Could not find Edge or Chrome.")


# Test pages POST their result text to /__results (the browser's stdout isn't reliably capturable).
RESULTS = {}
RESULT_READY = threading.Event()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode("utf-8")
        if self.path == "/__results":
            RESULTS["text"] = body
            RESULT_READY.set()
        elif self.path == "/__progress":
            # The last check a page reached, to say where a run that never finishes stopped.
            RESULTS["last"] = body
        self.send_response(204)
        self.end_headers()


def start_server():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def run_browser(browser, url, real_time=False):
    RESULTS.clear()
    RESULT_READY.clear()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run",
               f"--user-data-dir={profile}", "--window-size=1100,915",
               *([] if real_time else ["--virtual-time-budget=400000"]), url]
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            RESULT_READY.wait(timeout=180)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
    if "text" not in RESULTS and "last" in RESULTS:
        return f"(no result received; the last check was: {RESULTS['last']})\nFAIL the run did not finish"
    if "text" not in RESULTS:
        return "(no result received: the page never ran a check, so look for a syntax error in it)\nFAIL the run did not start"
    return RESULTS.get("text")


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # results include ▲ and →
    browser = find_browser()
    server = start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    failed = False
    try:
        if "--perf" in sys.argv[1:]:
            # Real time, so the timings are real; slow screens are reported, not failed.
            print(run_browser(browser, f"{base}/tests/perf.html", real_time=True) or "(no result received)")
            return
        for page in ("test.html", "e2e.html"):
            body = run_browser(browser, f"{base}/tests/{page}")
            print(f"== {page} ==\n{body or '(no result received)'}\n")
            if not body or "FAIL" in body:
                failed = True
    finally:
        server.shutdown()
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
