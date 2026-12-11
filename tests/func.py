"""Functional QA — drives the real UI with selenium and exercises every tab.
Usage: uv run python tests/func.py
"""
import time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

BASE = "http://127.0.0.1:8402"
OUT = Path(__file__).parent / "shots"
OUT.mkdir(exist_ok=True)
TOKEN = Path("~/.config/quantlab/token").expanduser().read_text().strip()

def driver():
    o = Options()
    o.binary_location = "/usr/bin/chromium"
    for a in ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
              "--window-size=1680,1050", "--force-device-scale-factor=1",
              "--disable-gpu"]:
        o.add_argument(a)
    return webdriver.Chrome(service=Service("/usr/bin/chromedriver"), options=o)

def shot(d, name):
    p = OUT / f"{name}.png"
    d.save_screenshot(str(p))
    print("shot:", p.name)

def js_errs(d):
    try:
        return [l["message"][:250] for l in d.get_log("browser")
                if l.get("level") == "SEVERE"]
    except Exception:
        return []

def go(d, tab, wait=1.6):
    d.get(BASE + "/#/" + tab)
    time.sleep(wait)
    for e in js_errs(d):
        print(f"  JS-ERR [{tab}]:", e)

def clk(d, css, i=0):
    e = d.find_elements(By.CSS_SELECTOR, css)[i]
    d.execute_script("arguments[0].scrollIntoView({block:'center'});", e)
    time.sleep(0.3)
    e.click()
    return e

def waitfor(d, css, secs=40, gone=False):
    for _ in range(secs):
        found = bool(d.find_elements(By.CSS_SELECTOR, css))
        if found != gone:
            return True
        time.sleep(1)
    return False

def main():
    d = driver()
    try:
        d.get(BASE + "/login")
        d.execute_script(
            "return fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},"
            "body:JSON.stringify({token:arguments[0]})}).then(r=>r.ok)", TOKEN)
        time.sleep(0.3)

        # ---- START: click a model, send a chat
        go(d, "start")
        clk(d, "#mrows .mrow", 3)
        time.sleep(1.0)
        inp = clk(d, "#chat-in")
        inp.send_keys("Are you magic? Answer in one sentence.")
        clk(d, "#chat-send")
        waitfor(d, ".chat-msg.bot:nth-of-type(3)", 40) or waitfor(d, ".chat-metrics b", 20)
        time.sleep(0.5)
        shot(d, "f-start-chat")

        # ---- TOKENS: type + run real guess
        go(d, "tokens")
        ti = clk(d, "#tok-in")
        ti.clear(); ti.send_keys("unbelievable tokenizers, batman!")
        time.sleep(0.5)
        clk(d, "#g-run")
        waitfor(d, "#g-res .gtok", 45)
        time.sleep(0.5)
        gtoks = d.find_elements(By.CSS_SELECTOR, "#g-res .gtok")
        if gtoks:
            clk(d, "#g-res .gtok", 0); time.sleep(0.4)
        shot(d, "f-tokens-guess")

        # ---- NEURON: press AND preset + check gate
        go(d, "neuron")
        clk(d, "[data-preset='1,1,-1.5']")
        time.sleep(0.3)
        clk(d, "#gate-check")
        time.sleep(0.4)
        shot(d, "f-neuron-gate")

        # ---- GROW: train a bit
        go(d, "grow")
        clk(d, "#b-train")
        time.sleep(6)
        clk(d, "#b-train")
        shot(d, "f-grow-trained")

        # ---- ANATOMY: click a block, change quant, move ctx
        go(d, "anatomy", wait=2.5)
        if d.find_elements(By.CSS_SELECTOR, "#asvg .blk"):
            clk(d, "#asvg .blk", 2); time.sleep(0.4)
        shot(d, "f-anatomy")

        # ---- GENERATE: stream a short run
        go(d, "generate")
        mx = clk(d, "#g-max")
        mx.clear(); mx.send_keys("24")
        clk(d, "#g-go")
        waitfor(d, "#g-out .gtok", 60)
        for _ in range(60):
            if not d.find_elements(By.CSS_SELECTOR, "#g-out .cursor"):
                break
            time.sleep(1)
        if d.find_elements(By.CSS_SELECTOR, "#g-out .gtok"):
            clk(d, "#g-out .gtok", 0)
        time.sleep(0.4)
        shot(d, "f-generate-stream")

        # ---- HARDWARE: measure smollm2 with small ctx
        go(d, "hardware", wait=2.5)
        clk(d, "#mm-ctx")
        d.execute_script("arguments[0].value=4096;arguments[0].dispatchEvent(new Event('input'))",
                         d.find_element(By.CSS_SELECTOR, "#mm-ctx"))
        clk(d, "#mm-go")
        waitfor(d, "#mm-res .learn", 120)
        shot(d, "f-hardware-measure")

        # sanity: quest counter moved
        prog = d.find_element(By.CSS_SELECTOR, "#nav-prog").text
        print("nav progress:", prog)
    finally:
        d.quit()

if __name__ == "__main__":
    main()
