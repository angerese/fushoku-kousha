/*:
 * @target MZ
 * @plugindesc [腐蝕校舎] スマホ用の画面ボタン（十字キー・殴る/調べる・撃つ・走る）
 * @author Claude
 *
 * @help
 * タッチ操作の端末でだけ、画面に操作ボタンを表示します。
 *   左下: 十字キー（押している間その方向へ移動）
 *   右下: 「決定/調べる/殴る」「撃つ」「走る」(押している間ダッシュ)「メニュー/戻る」
 * 十字キー・決定・メニュー/戻る はタイトル・メニュー・セーブ画面でも使えるので、
 * ボタンだけで最後まで遊べます。
 * 画面をタップして移動する通常のタッチ操作もそのまま使えます。
 * URLの末尾に ?touch を付けると、PCでもボタンを表示します。
 *
 * 画面が横長のとき(スマホの横持ちなど)は、ゲーム画面の横幅を
 * 画面の比率に合わせて広げ、画面いっぱいに表示します。
 * 回転したときはマップ画面で自動的に切り替わります。
 */
(() => {
    // ブラウザ版では常に画面サイズに合わせて拡大縮小する
    Graphics._defaultStretchMode = function() { return true; };

    // ---------------------------------------------------------- 横長画面に合わせて解像度を広げる
    const BASE_W = 816, MAX_W = 1600;
    const viewW = () => document.documentElement.clientWidth || window.innerWidth;
    const viewH = () => document.documentElement.clientHeight || window.innerHeight;
    const wantedWidth = () => {
        const h = Graphics.height || 624;
        const w = Math.round(h * viewW() / Math.max(1, viewH()));
        return Math.max(BASE_W, Math.min(MAX_W, w - (w % 2)));
    };
    Graphics._stretchWidth = function() { return viewW(); };
    Graphics._stretchHeight = function() { return viewH(); };   // モバイルの0.9倍縮小をやめる

    const _resizeScreen = Scene_Boot.prototype.resizeScreen;
    Scene_Boot.prototype.resizeScreen = function() {
        _resizeScreen.call(this);
        const w = wantedWidth();
        if (w !== Graphics.width) Graphics.resize(w, Graphics.height);
    };

    // 回転などで比率が変わったら、安全なタイミングで作り直す
    let resizeTimer = 0;
    const tryApplyResize = () => {
        if (!Graphics._app) return;
        const w = wantedWidth();
        if (Math.abs(w - Graphics.width) < 8) return;
        const sc = SceneManager._scene;
        if (!sc || SceneManager.isSceneChanging()) return;
        const onMap = sc.constructor === Scene_Map && sc.isStarted && sc.isStarted() &&
            !$gameMap.isEventRunning() && !$gameMessage.isBusy() && !$gamePlayer.isTransferring();
        const onTitle = sc.constructor === Scene_Title;
        if (!onMap && !onTitle) return;
        Graphics.resize(w, Graphics.height);
        SceneManager.goto(sc.constructor);
    };
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { if (Graphics._canvas) Graphics._updateAllElements(); }, 50);
    });
    setInterval(tryApplyResize, 400);

    // 縦持ちのときはゲーム画面を上に寄せ、下をボタン用に空ける
    const _centerElement = Graphics._centerElement;
    Graphics._centerElement = function(element) {
        _centerElement.call(this, element);
        if (window.innerHeight > window.innerWidth * 1.1) {
            element.style.bottom = "auto";
            element.style.top = "max(8px, env(safe-area-inset-top))";
        }
    };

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
#hz-menu{width:62px;height:62px;right:90px;bottom:96px;background:rgba(90,90,90,.6);font-size:11px;white-space:nowrap}
#hz-full{position:fixed;z-index:21;top:max(8px,env(safe-area-inset-top));right:64px;padding:6px 10px;border-radius:8px;
 background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.4);color:#fff;font:bold 13px sans-serif}
@media (max-height:480px) and (orientation:landscape){
 #hz-pad{transform:scale(.8);transform-origin:left bottom;opacity:.8}
 #hz-btns{transform:scale(.8);transform-origin:right bottom;opacity:.8}
}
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
        mk("hz-ok", "決定<br>調べる<br>殴る", "ok");
        mk("hz-shoot", "撃つ", "shoot");
        mk("hz-dash", "走る", "shift");
        mk("hz-menu", "メニュー<br>戻る", "escape");
        document.body.appendChild(pad);
        document.body.appendChild(btns);

        // 全画面ボタン(アドレスバーを消す)。対応しているブラウザだけ
        const root = document.documentElement;
        const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
        const full = document.createElement("div");
        full.id = "hz-full"; full.textContent = "全画面";
        const goFull = e => {
            e.preventDefault(); e.stopPropagation();
            const req = root.requestFullscreen || root.webkitRequestFullscreen;
            try {
                const p = req.call(root, { navigationUI: "hide" });
                const lock = () => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {}); } catch (_) {} };
                if (p && p.then) p.then(lock).catch(() => {}); else lock();
            } catch (_) {}
        };
        full.addEventListener("touchend", goFull, { passive: false });
        full.addEventListener("click", goFull);
        full.addEventListener("touchstart", block, { passive: false });
        full.addEventListener("pointerdown", block);
        full.addEventListener("mousedown", block);
        if (canFull) document.body.appendChild(full);

        let lastScene = null;
        const tick = () => {
            const s = SceneManager._scene;
            const onMap = !!(s && s.constructor === Scene_Map);
            const ready = !!(s && s.constructor !== Scene_Boot);
            // 十字キー・決定・メニュー/戻る はどの画面でも使える(タイトル・メニュー・セーブ画面も)
            pad.style.display = ready ? "" : "none";
            btns.style.display = ready ? "" : "none";
            const gun = onMap && window.$gameSwitches && $gameSwitches.value(4);
            document.getElementById("hz-shoot").style.display = gun ? "" : "none";
            document.getElementById("hz-dash").style.display = onMap ? "" : "none";
            if (s !== lastScene) {            // 画面が切り替わったら押しっぱなしを解除
                lastScene = s;
                for (const k in held) if (held[k]) press(k, false);
                document.querySelectorAll(".on").forEach(el => el.classList.remove("on"));
            }
            const isFull = document.fullscreenElement || document.webkitFullscreenElement;
            full.style.display = canFull && !isFull ? "" : "none";
            requestAnimationFrame(tick);
        };
        tick();
    };
    if (document.body) build(); else window.addEventListener("DOMContentLoaded", build);

    // the touch HUD hint text
    if (window.HorrorAction) HorrorAction.touchMode = true;
})();
