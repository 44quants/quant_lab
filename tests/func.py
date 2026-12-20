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

        # ---- THINK: the exam duel (llama3.1:8b — slow first load)
        go(d, "think", wait=2.5)
        if d.find_elements(By.CSS_SELECTOR, "#tk-go"):
            clk(d, "#tk-go")
            waitfor(d, "#tk-direct .chat-metrics", 180)
            waitfor(d, "#tk-cot .chat-metrics", 180)
            time.sleep(0.5)
            shot(d, "f-think-duel")
        # truth serum
        if d.find_elements(By.CSS_SELECTOR, "#ts-go"):
            clk(d, "#ts-go")
            waitfor(d, ".serum-row .ctok", 120)
            time.sleep(0.4)
            shot(d, "f-think-serum")
        # sycophancy
        if d.find_elements(By.CSS_SELECTOR, "#sy-go"):
            clk(d, "#sy-go")
            waitfor(d, "#sy-out .duel-b", 120)
            time.sleep(0.4)
            shot(d, "f-think-sycophant")
        # native thinker dissection (only present with a thinking model installed)
        if d.find_elements(By.CSS_SELECTOR, "#nt-go"):
            clk(d, "#nt-go")
            ok = waitfor(d, ".thinksplit", 300)
            print("  native thinker dissection:", ok)
            time.sleep(0.4)
            shot(d, "f-think-native")

        # ---- SHAPE: peel the base model
        go(d, "shape", wait=2.5)
        if d.find_elements(By.CSS_SELECTOR, "#bm-go"):
            clk(d, "#bm-go")
            waitfor(d, "#bm-raw .chat-metrics", 180)
            time.sleep(0.4)
            shot(d, "f-shape-base")
        # reward model game: full training loop — 4 judgments then the showdown
        if d.find_elements(By.CSS_SELECTOR, "#rm-deal"):
            for round_i in range(4):
                clk(d, "#rm-deal")
                if not waitfor(d, ".jcard", 150):
                    print("  judge: no cards round", round_i)
                    break
                time.sleep(0.4)
                clk(d, ".jcard", 0)
                time.sleep(0.5)
            shot(d, "f-shape-judge")
            if d.find_elements(By.CSS_SELECTOR, "#rm-bo4:not([disabled])"):
                clk(d, "#rm-bo4")
                ok = waitfor(d, "#rm-bo4-out .jcard", 200)
                print("  best-of-4 showdown:", ok)
                time.sleep(0.4)
                shot(d, "f-shape-showdown")
            else:
                print("  WARN: showdown still locked after 4 judgments")
        # copy machine — distillation in miniature (teacher 3 probes + student 2 runs)
        if d.find_elements(By.CSS_SELECTOR, "#dc-go"):
            clk(d, "#dc-go")
            ok = waitfor(d, "#dc-out .duel", 500)
            print("  copy machine:", ok)
            time.sleep(0.5)
            d.execute_script("window.scrollTo(0, document.body.scrollHeight);")
            time.sleep(0.4)
            shot(d, "f-shape-copy")

        # ---- SCALE: two speed measurements + carpool + router
        go(d, "scale", wait=2.5)
        if d.find_elements(By.CSS_SELECTOR, "#sp-go"):
            clk(d, "#sp-go")
            waitfor(d, "#spchart circle", 120)
            # second measurement at a different size
            chips = d.find_elements(By.CSS_SELECTOR, "#sp-sizes .chip")
            if len(chips) > 2:
                d.execute_script("arguments[0].scrollIntoView({block:'center'});", chips[2])
                time.sleep(0.2)
                chips[2].click()
                time.sleep(0.2)
                clk(d, "#sp-go")
                waitfor(d, "#spchart circle", 60)
                time.sleep(2)
            shot(d, "f-scale-speeds")
        if d.find_elements(By.CSS_SELECTOR, "#cp-1"):
            clk(d, "#cp-1")
            waitfor(d, ".carprow", 120)
            clk(d, "#cp-4")
            waitfor(d, "#cp-verdict .learn", 180)
            time.sleep(0.4)
            shot(d, "f-scale-carpool")
        if d.find_elements(By.CSS_SELECTOR, "#moe-feed"):
            clk(d, "#moe-feed")
            time.sleep(3.5)
            clk(d, "#moe-feed")
            shot(d, "f-scale-moe")
        # MoE vs dense race — heavy: first load of a big MoE takes minutes.
        # run only when a MoE model is installed (picker exists in the UI)
        if d.find_elements(By.CSS_SELECTOR, "#mx-go"):
            clk(d, "#mx-go")
            ok = waitfor(d, "#mx-out .carprow", 600)
            print("  moe race row:", ok)
            waitfor(d, "#mx-out .learn", 240)
            time.sleep(0.4)
            shot(d, "f-scale-race")

        # sanity: quest counter moved
        prog = d.find_element(By.CSS_SELECTOR, "#nav-prog").text
        print("nav progress:", prog)
    finally:
        d.quit()

if __name__ == "__main__":
    main()
