"""QA: the whole app, clicked through in a real browser.   py -3 test/qa.py

Builds and starts the server on a free port with QA=1 and a throwaway database, opens /qa (test/qa.html and test/qa.js) in headless
Microsoft Edge, which drives the real page in a frame and checks what the server stored, and prints the steps. Exit code 0
only if every step passed. Edge ships with Windows. Its virtual time runs the page's waits (the
wheel, the saves' 600 ms) at once, so the run takes seconds. Headless Edge draws no animation frames in virtual time, so it
runs with reduced motion on (the wheel jumps to its name, as it does for anyone who asks for less motion); the animated path is
the same steps in a visible browser: open /qa there. Without Edge it says so and exits 2: open /qa by hand on a server started
with QA=1 instead.
"""
import html
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CRATE = ["--manifest-path", os.path.join(HERE, "..", "server", "Cargo.toml")]
EDGES = [os.path.expandvars(p) for p in (r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
                                          r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe")]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    edge = next((p for p in EDGES if os.path.isfile(p)), None) or shutil.which("msedge")
    if not edge:
        print("QA skipped: Microsoft Edge not found. Start the server with QA=1 and open /qa in any browser.")
        return 2
    if subprocess.run(["cargo", "build", "--quiet", *CRATE]).returncode:
        return 1
    meta = subprocess.run(["cargo", "metadata", "--no-deps", "--format-version=1", *CRATE], capture_output=True, check=True)
    exe = os.path.join(json.loads(meta.stdout)["target_directory"], "debug", "freethismonth")
    tmp = tempfile.mkdtemp(prefix="ftm-qa-")
    port = free_port()
    env = dict(os.environ, QA="1", PORT=str(port), DATA_DIR=tmp)
    server = subprocess.Popen([exe], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        ready = server.stdout.readline()  # the server prints this line once it is listening: no waiting on a clock
        if "http://localhost" not in ready:
            print("QA FAIL: the server did not start:", ready, server.stdout.read())
            return 1
        run = subprocess.run([edge, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--force-prefers-reduced-motion",
                              "--user-data-dir=" + os.path.join(tmp, "edge"), "--virtual-time-budget=180000",
                              "--dump-dom", f"http://localhost:{port}/qa"], capture_output=True, text=True, timeout=300)
        m = re.search(r'<pre id="result"[^>]*>(.*?)</pre>', run.stdout, re.S)
        report = html.unescape(m[1]) if m else "QA FAIL: no result from the browser\n" + run.stderr[-2000:]
        print(report)
        server.terminate()
        log = server.communicate(timeout=10)[0]
        if log.strip():
            print("\nserver output:\n" + log)
        return 0 if "QA PASS" in report else 1
    finally:
        if server.poll() is None:
            server.kill()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
