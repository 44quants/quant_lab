# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Screenshot driver — headless chromium + selenium.
Usage: uv run python tests/shot.py [WxH] [tab...]
e.g. `shot.py 840x700 tokens neuron` shoots at a 840px-wide window.
"""
import os
import sys, time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By

BASE = os.environ.get("QLAB_URL", "http://127.0.0.1:8402")
OUT = Path(__file__).parent / "shots"
OUT.mkdir(exist_ok=True)
TOKEN = Path("~/.config/quantlab/token").expanduser().read_text().strip()

TABS = ["start", "tokens", "chat", "neuron", "grow", "anatomy", "generate", "hardware", "think", "truth", "shape", "inject", "scale", "clinic"]

def driver(w=1680, h=1050):
    o = Options()
    o.binary_location = "/usr/bin/chromium"
    for a in ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
              f"--window-size={w},{h}", "--force-device-scale-factor=1",
              "--disable-gpu"]:
        o.add_argument(a)
    return webdriver.Chrome(service=Service("/usr/bin/chromedriver"), options=o)

def login(d):
    d.get(BASE + "/login")
    d.execute_script(
        "return fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},"
        "body:JSON.stringify({token:arguments[0]})}).then(r=>r.ok)", TOKEN)
    time.sleep(0.4)

def shot(d, name):
    p = OUT / f"{name}.png"
    d.save_screenshot(str(p))
    print("shot:", p)

def errors(d):
    try:
        logs = d.get_log("browser")
        return [l for l in logs if l.get("level") == "SEVERE"]
    except Exception:
        return []

if __name__ == "__main__":
    args = sys.argv[1:]
    wh = args[0] if args and "x" in args[0] else "1680x1050"
    w, h = map(int, wh.split("x"))
    tabs = [a for a in args[1:] if a in TABS] or TABS
    suffix = f"@{wh}" if wh != "1680x1050" else ""
    d = driver(w, h)
    try:
        login(d)
        for tab in tabs:
            d.get(BASE + "/#/" + tab)
            time.sleep(2.2)
            errs = errors(d)
            for e in errs:
                print(f"  JS-ERR [{tab}]:", e.get("message", "")[:300])
            shot(d, tab + suffix)
    finally:
        d.quit()
