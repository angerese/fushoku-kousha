/*:
 * @target MZ
 * @plugindesc [腐蝕校舎] スマホ用の画面ボタン（十字キー・殴る/調べる・撃つ・走る）
 * @author Claude
 *
 * @help
 * タッチ操作の端末でだけ、画面に操作ボタンを表示します。
 *   左下: 十字キー（押している間その方向へ移動）
 *   右下: 「調べる/殴る」(決定) 「撃つ」 「走る」(押している間ダッシュ)
 * 画面をタップして移動する通常のタッチ操作もそのまま使えます。
 * URLの末尾に ?touch を付けると、PCでもボタンを表示します。
 */
(() => {
    // ブラウザ版では常に画面サイズに合わせて拡大縮小する
    Graphics._defaultStretchMode = function() { return true; };

    // 縦持ちのときはゲーム画面を上に寄せ、下をボタン用に空ける
    const _centerElement = Graphics._centerElement;
    Graphics._centerElement = function(element) {
        _centerElement.call(this, element);
        if (window.innerHeight > window.innerWidth * 1.1) {
            element.style.bottom = "auto";
            element.style.top = "max(8px, env(safe-area-inset-top))";
        }
    };
    window.addEventListener("resize", () => { if (Graphics._canvas) Graphics._updateAllElements(); });

    const isTouch = ("ontouchstart" in window) || navigator.maxTouchPoints > 0 ||
        (window.matchMedia && matchMedia("(pointer: coarse)").matches) || /[?&#]touch/.test(location.href);
    if (!isTouch) return;

    const css = `
#hz-pad{position:fixed;z-index:20;left:max(12px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));
 width:150px;height:150px;touch-action:none;user-select:none;-webkit-user-select:none}
#hz-pad .k{position:absolute;width:50px;height:50px;border-radius:10px;background:rgba(255,255,255,.16);
 border:2px solid rgba(255,255,255,.35);color:#fff;font:bold 20px/46px sans-serif;text-align:center}
#hz-pad .k.on,#hz-btns .b.on{background:rgba(255,255,255,.45)}
#hz-btns{position:fixed;z-index:20;right:max(12px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));
 width:170px;height:160px;touch-action:none;user-select:none;-webkit-user-select:none}
#hz-btns .b{position:absolute;border-radius:50%;color:#fff;font:bold 15px/1.1 sans-serif;display:flex;align-items:center;
 justify-content:center;text-align:center;border:2px solid rgba(255,255,255,.45)}
#hz-ok{width:78px;height:78px;right:0;bottom:12px;background:rgba(60,140,80,.55)}
#hz-shoot{width:68px;height:68px;right:88px;bottom:0;background:rgba(170,50,50,.55)}
#hz-dash{width:58px;height:58px;right:12px;bottom:98px;background:rgba(60,80,150,.5);font-size:13px}
`;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);

    const held = {};
    const seen = {};       // key -> pressed state has been read by Input.update at least once
    const release = {};    // release requested before it was seen
    const press = (key, on, el) => {
        if (el) el.classList.toggle("on", on);
        if (on) {
            held[key] = true; seen[key] = false; release[key] = false;
            Input._currentState[key] = true;
        } else if (held[key] && !seen[key]) {
            release[key] = true;           // very short tap: keep it until the game sees it
        } else {
            held[key] = false; Input._currentState[key] = false;
        }
    };
    const _inputUpdate = Input.update;
    Input.update = function() {
        for (const k in held) if (held[k]) this._currentState[k] = true;
        _inputUpdate.call(this);
        for (const k in held) {
            if (held[k]) seen[k] = true;
            if (release[k]) { release[k] = false; held[k] = false; this._currentState[k] = false; }
        }
    };

    const block = e => { e.stopPropagation(); };
    const wire = (el, key) => {
        const down = e => { e.preventDefault(); e.stopPropagation(); press(key, true, el); };
        const up = e => { e.preventDefault(); e.stopPropagation(); press(key, false, el); };
        el.addEventListener("touchstart", down, { passive: false });
        el.addEventListener("touchend", up, { passive: false });
        el.addEventListener("touchcancel", up, { passive: false });
        el.addEventListener("mousedown", down);
        el.addEventListener("mouseup", up);
        el.addEventListener("mouseleave", up);
        el.addEventListener("pointerdown", block);
        el.addEventListener("pointerup", block);
    };

    const build = () => {
        const pad = document.createElement("div");
        pad.id = "hz-pad";
        const dirs = [["up", "▲", 50, 0], ["left", "◀", 0, 50], ["right", "▶", 100, 50], ["down", "▼", 50, 100]];
        const keys = {};
        for (const [key, label, x, y] of dirs) {
            const k = document.createElement("div");
            k.className = "k"; k.textContent = label; k.style.left = x + "px"; k.style.top = y + "px";
            pad.appendChild(k); keys[key] = k;
        }
        // slide between directions with one finger
        const fromPoint = t => {
            const r = pad.getBoundingClientRect();
            const dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
            if (Math.hypot(dx, dy) < 14) return null;
            return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
        };
        const setDir = d => { for (const k in keys) press(k, k === d, keys[k]); };
        const move = e => {
            e.preventDefault(); e.stopPropagation();
            const t = e.touches ? e.touches[0] : e;
            if (t) setDir(fromPoint(t));
        };
        const end = e => { e.preventDefault(); e.stopPropagation(); setDir(null); };
        pad.addEventListener("touchstart", move, { passive: false });
        pad.addEventListener("touchmove", move, { passive: false });
        pad.addEventListener("touchend", end, { passive: false });
        pad.addEventListener("touchcancel", end, { passive: false });
        let mouse = false;
        pad.addEventListener("mousedown", e => { mouse = true; move(e); });
        pad.addEventListener("mousemove", e => { if (mouse) move(e); });
        pad.addEventListener("mouseup", e => { mouse = false; end(e); });
        pad.addEventListener("mouseleave", e => { if (mouse) { mouse = false; end(e); } });
        pad.addEventListener("pointerdown", block);
        pad.addEventListener("pointerup", block);

        const btns = document.createElement("div");
        btns.id = "hz-btns";
        const mk = (id, label, key) => {
            const b = document.createElement("div");
            b.id = id; b.className = "b"; b.innerHTML = label;
            btns.appendChild(b); wire(b, key);
        };
        mk("hz-ok", "調べる<br>殴る", "ok");
        mk("hz-shoot", "撃つ", "shoot");
        mk("hz-dash", "走る", "shift");
        document.body.appendChild(pad);
        document.body.appendChild(btns);

        // show only while a map is on screen
        const tick = () => {
            const s = SceneManager._scene;
            const onMap = s && s.constructor === Scene_Map;
            pad.style.display = onMap ? "" : "none";
            btns.style.display = onMap ? "" : "none";
            const gun = onMap && window.$gameSwitches && $gameSwitches.value(4);
            document.getElementById("hz-shoot").style.display = gun ? "" : "none";
            if (!onMap) { for (const k in held) if (held[k]) press(k, false); }
            requestAnimationFrame(tick);
        };
        tick();
    };
    if (document.body) build(); else window.addEventListener("DOMContentLoaded", build);

    // the touch HUD hint text
    if (window.HorrorAction) HorrorAction.touchMode = true;
})();
