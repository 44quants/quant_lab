# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Live click-through of the new Chat tab + letter trick. Prints PASS/FAIL per step."""
import os
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from shot import driver, login, shot
from selenium.webdriver.common.by import By

d = driver(1680, 1050)
ok = True
def check(name, cond, extra=""):
    global ok
    ok = ok and cond
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if extra else ""), flush=True)

def clk(el):
    d.execute_script("arguments[0].scrollIntoView({block:'center'})", el)
    time.sleep(0.3)
    el.click()

def wait_gone(sel, timeout=90):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if not d.find_elements(By.CSS_SELECTOR, sel):
            return True
        time.sleep(1)
    return False

try:
    login(d)
    d.get(os.environ.get("QLAB_URL", "http://127.0.0.1:8402") + "/#/chat")
    time.sleep(2.2)

    # --- resend inspector: 2 sends ---
    for msg in ["hi, my name is Dyzio", "what is my name?"]:
        inp = d.find_element(By.ID, "cc-in")
        inp.clear(); inp.send_keys(msg)
        clk(d.find_element(By.ID, "cc-send"))
        check(f"script: reply to '{msg[:14]}' arrived",
              wait_gone(".chat-thinking"), "reply timeout")
    lines = d.find_elements(By.CSS_SELECTOR, "#cc-script .sline")
    cap = d.find_element(By.ID, "cc-cap").text
    check("script: transcript lines rendered", len(lines) >= 4, f"{len(lines)} lines")
    check("script: hidden sys line visible", any("HIDDEN" in l.text.upper() for l in lines))
    check("script: prompt tokens shown", "re-read" in cap and "tokens" in cap, cap[:90])
    shot(d, "chat-script")

    # --- persona ---
    clk(d.find_element(By.ID, "pa-go"))
    wait_gone("#pa-out .chat-thinking")
    pa = d.find_element(By.ID, "pa-out").text
    check("persona: got reply", len(pa) > 10 and "thinking" not in pa, pa[:60])
    check("persona: hidden line echoed", "hidden" in pa.lower(), pa[:60])
    shot(d, "chat-persona")

    # --- desk: 512 + lots of small talk → expect FORGET ---
    clk(d.find_element(By.ID, "dk-go"))
    wait_gone("#dk-res .chat-thinking")
    res = d.find_element(By.ID, "dk-res").text
    check("desk: overflow run completes", ("forgot" in res) or ("remembered" in res), res[:90])
    check("desk: 512+450tok forgets", "forgot" in res, res[:90])
    shot(d, "chat-desk-forgot")

    # --- desk: 4096 → expect REMEMBER ---
    d.execute_script("arguments[0].value=4096; arguments[0].dispatchEvent(new Event('input'))",
                     d.find_element(By.ID, "dk-ctx"))
    clk(d.find_element(By.ID, "dk-go"))
    wait_gone("#dk-res .chat-thinking")
    res = d.find_element(By.ID, "dk-res").text
    check("desk: 4096 desk remembers", "remembered" in res, res[:90])
    shot(d, "chat-desk-remember")

    # --- tokens: letter trick ---
    d.get(os.environ.get("QLAB_URL", "http://127.0.0.1:8402") + "/#/tokens")
    time.sleep(2.0)
    clk(d.find_element(By.ID, "lc-go"))
    wait_gone("#lc-res .chat-thinking")
    lc = d.find_element(By.ID, "lc-res").text
    check("letters: verdict rendered", "real answer" in lc and "3" in lc, lc[:90])
    check("letters: chunks shown", len(d.find_elements(By.CSS_SELECTOR, "#lc-res .tok")) >= 2)
    shot(d, "tokens-letters")

finally:
    print("\nALL OK" if ok else "\nSOME FAILURES")
    d.quit()
