/*:
 * @target MZ
 * @plugindesc 夏灯の約束 ノベルシステム（立ち絵・背景・バックログ・オート・スキップ・タッチ操作・演出）
 * @author Claude
 * @help
 * スクリプトから NV.ch('hiyori','smile','L') のように呼び出して使います。
 * シナリオは _generator/story/*.txt から compile.py でイベントに変換されます。
 */
(() => {
    'use strict';

    // ------------------------------------------------------------------
    // 定数
    // ------------------------------------------------------------------
    // 画面の向き：横 1280×720 / 縦 720×1280（端末の向きに合わせて自動で切り替え）
    let W = 1280, H = 720;
    const LAND = { w: 1280, h: 720 }, PORT = { w: 720, h: 1280 };
    const isPortrait = () => W < H;
    const wantPortrait = () => window.innerHeight > window.innerWidth * 1.05;
    const MSG_H = 176;          // メッセージウィンドウの高さ
    const BAR = () => isPortrait() ? { bw: 130, bh: 80, gap: 7, font: 26 } : { bw: 118, bh: 50, gap: 8, font: 21 };
    function msgTop() {
        return isPortrait() ? H - 16 - BAR().bh - 14 - MSG_H : H - 14 - MSG_H;
    }
    function applySize(portrait) {
        const d = portrait ? PORT : LAND;
        W = d.w; H = d.h;
        Graphics.resize(W, H);
        Graphics.boxWidth = W - 8;
        Graphics.boxHeight = H - 8;
    }
    const POS = { L: 330, C: 640, R: 950 };
    const CHAR_PICS = [10, 11, 12];
    const PIC_BG = 1, PIC_BG2 = 2, PIC_CG = 20;
    const VAR = { hiyori: 1, shizuku: 2, rio: 3 };
    const COLOR = { hiyori: '#ff9a4c', shizuku: '#7fa8ff', rio: '#c9a2ff' };
    const NAME = { hiyori: 'ひより', shizuku: 'しずく', rio: 'リオ' };
    const ENDINGS = [
        { key: 'hiyori_good', title: '七年越しの灯籠', who: 'hiyori', good: true },
        { key: 'hiyori_normal', title: '帰れたら、帰るね', who: 'hiyori', good: false },
        { key: 'shizuku_good', title: 'また来る星', who: 'shizuku', good: true },
        { key: 'shizuku_normal', title: 'さようなら、星の家', who: 'shizuku', good: false },
        { key: 'rio_good', title: '一番前で待ってる', who: 'rio', good: true },
        { key: 'rio_normal', title: 'まだ書けない歌詞', who: 'rio', good: false },
    ];

    // スマホでも常に画面いっぱいに拡大
    Graphics._defaultStretchMode = function() { return true; };

    const _resizeScreen = Scene_Boot.prototype.resizeScreen;
    Scene_Boot.prototype.resizeScreen = function() {
        _resizeScreen.call(this);
        applySize(wantPortrait());
    };
    // 回転したら、今の画面を新しい向きで作り直す（物語の進行はそのまま）
    const ROTATABLE = ['Scene_Map', 'Scene_Title', 'Scene_NVMenu', 'Scene_NVLog', 'Scene_NVEndings', 'Scene_Save', 'Scene_Load', 'Scene_Options', 'Scene_GameEnd'];
    let rotateTimer = 0;
    window.addEventListener('resize', () => { rotateTimer = 12; });
    const _smUpdateMain = SceneManager.updateMain;
    SceneManager.updateMain = function() {
        _smUpdateMain.call(this);
        if (rotateTimer > 0 && --rotateTimer === 0) rotateTimer = NV.checkRotate() ? 0 : 20;
    };
    const checkRotate = function() {
        const want = wantPortrait();
        if (want === isPortrait()) return true;
        const sc = SceneManager._scene;
        if (!sc || SceneManager.isSceneChanging() || !sc.isStarted() || !ROTATABLE.includes(sc.constructor.name)) return false;
        applySize(want);
        SceneManager.goto(sc.constructor);
        return true;
    };

    // ------------------------------------------------------------------
    // NV API
    // ------------------------------------------------------------------
    const NV = {
        isPortrait,
        msgTop,
        checkRotate: () => checkRotate(),
        auto: false,
        skip: false,
        hideUI: false,
        ENDINGS,

        sys() {
            const s = $gameSystem;
            if (!s._nv) s._nv = { slots: {}, outfit: {}, expr: {}, backlog: [], fx: '' };
            return s._nv;
        },
        isSkipping() {
            if (SceneManager._scene && SceneManager._scene._nvChoiceActive) return false;
            return this.skip || Input.isPressed('control');
        },

        // ---- 背景 ----
        bg(name, dur) {
            const sc = $gameScreen;
            if (!dur || this.isSkipping()) {
                sc.showPicture(PIC_BG, name, 0, 0, 0, 100, 100, 255, 0);
                sc.erasePicture(PIC_BG2);
                return;
            }
            sc.showPicture(PIC_BG2, name, 0, 0, 0, 100, 100, 0, 0);
            sc.movePicture(PIC_BG2, 0, 0, 0, 100, 100, 255, 0, dur, 0);
        },

        // ---- 立ち絵 ----
        file(name, expr) {
            const o = this.sys().outfit[name] || 'u';
            return `ch_${name}_${o}_${expr}`;
        },
        ch(name, expr, pos) {
            const s = this.sys();
            const sc = $gameScreen;
            expr = expr || s.expr[name] || 'normal';
            s.expr[name] = expr;
            const slot = s.slots[name];
            if (slot) {
                const p = sc.picture(slot.pic);
                const curX = p ? p._x : POS[slot.pos] - 280;
                const curO = p ? p._opacity : 255;
                const tx = pos ? POS[pos] - 280 : (p ? p._targetX : curX);
                sc.showPicture(slot.pic, this.file(name, expr), 0, curX, p ? p._y : 0, 100, 100, curO, 0);
                if (pos) slot.pos = pos;
                if (curX !== tx || curO < 255 || (p && p._y !== 0)) {
                    sc.movePicture(slot.pic, 0, tx, 0, 100, 100, 255, 0, this.isSkipping() ? 1 : 14, 2);
                }
                return;
            }
            const used = Object.values(s.slots).map(v => v.pic);
            const pic = CHAR_PICS.find(id => !used.includes(id)) || CHAR_PICS[0];
            pos = pos || 'C';
            s.slots[name] = { pic, pos };
            const x = POS[pos] - 280;
            sc.showPicture(pic, this.file(name, expr), 0, x, 12, 100, 100, 0, 0);
            sc.movePicture(pic, 0, x, 0, 100, 100, 255, 0, this.isSkipping() ? 1 : 14, 2);
        },
        expr(name, expr) {
            const s = this.sys();
            s.expr[name] = expr;
            if (s.slots[name]) this.ch(name, expr);
        },
        out(name) {
            const s = this.sys();
            const slot = s.slots[name];
            if (!slot) return;
            const p = $gameScreen.picture(slot.pic);
            if (p) $gameScreen.movePicture(slot.pic, 0, p._targetX, 0, 100, 100, 0, 0, this.isSkipping() ? 1 : 12, 2);
            delete s.slots[name];
        },
        outAll() {
            Object.keys(this.sys().slots).forEach(n => this.out(n));
        },
        outfit(name, o) {
            this.sys().outfit[name] = o;
        },

        // ---- CG ----
        cg(name) {
            $gameScreen.showPicture(PIC_CG, name, 0, 0, 0, 100, 100, 0, 0);
            $gameScreen.movePicture(PIC_CG, 0, 0, 0, 100, 100, 255, 0, this.isSkipping() ? 1 : 40, 0);
            const s = this.sys();
            s.seenCg = s.seenCg || {};
            if (!ConfigManager.nvCg) ConfigManager.nvCg = [];
            if (!ConfigManager.nvCg.includes(name)) { ConfigManager.nvCg.push(name); ConfigManager.save(); }
        },
        cgOff() {
            const p = $gameScreen.picture(PIC_CG);
            if (p) $gameScreen.movePicture(PIC_CG, 0, 0, 0, 100, 100, 0, 0, this.isSkipping() ? 1 : 30, 0);
        },

        // ---- 好感度 ----
        aff(name, n) {
            $gameVariables.setValue(VAR[name], $gameVariables.value(VAR[name]) + n);
            if (n > 0) {
                $gameTemp._nvPopups = $gameTemp._nvPopups || [];
                $gameTemp._nvPopups.push(name);
                if (!this.isSkipping()) AudioManager.playSe({ name: 'na_heart', volume: 70, pitch: 100, pan: 0 });
            }
        },

        // ---- 演出 ----
        fx(name) { this.sys().fx = name === 'off' ? '' : name; },
        card(title, sub, dur) {
            $gameTemp._nvCard = { title, sub: sub || '', t: 0, dur: dur || 150 };
            if (!dur) $gameSystem._nvDay = `${title}　${sub || ''}`;
        },
        ending(key) {
            if (!ConfigManager.nvEndings) ConfigManager.nvEndings = [];
            if (!ConfigManager.nvEndings.includes(key)) ConfigManager.nvEndings.push(key);
            ConfigManager.save();
            this.auto = false; this.skip = false;
            const e = ENDINGS.find(x => x.key === key);
            const n = ConfigManager.nvEndings.length;
            const who = e ? NAME[e.who] : '';
            const kind = e && e.good ? 'GOOD END' : 'NORMAL END';
            this.card(`${kind}「${e ? e.title : ''}」`, `${who}編　―　エンディング ${n} / ${ENDINGS.length}`, 330);
        },

        // ---- バックログ ----
        log(name, text) {
            const b = this.sys().backlog;
            b.push({ n: name, t: text });
            while (b.length > 200) b.shift();
        },
        clean(win, text) {
            let t = win.convertEscapeCharacters(text);
            t = t.replace(/\x1b[A-Z]+\[\d*\]/gi, '').replace(/\x1b./g, '');
            return t;
        },

        // ---- ロード時：表示中だった台詞から再開 ----
        rewind() {
            const it = $gameMap && $gameMap._interpreter;
            if (!it || !it._list) return;
            if (it._waitMode === 'message' || $gameMessage.isBusy()) {
                let i = Math.min(it._index - 1, it._list.length - 1);
                while (i > 0 && it._list[i].code !== 101) i--;
                if (i >= 0 && it._list[i].code === 101) {
                    it._index = i;
                    it._waitMode = '';
                    it._waitCount = 0;
                }
            }
        },
    };
    window.NV = NV;

    // 幼なじみの呼び名：名前の最初の1文字＋「ーくん」（初期名「湊」は読みから「みーくん」）
    NV.nickname = function() {
        const name = ($gameActors && $gameActors.actor(1)) ? $gameActors.actor(1).name() : '';
        const READING = { '湊': 'み' };
        const first = READING[name] || Array.from(name)[0] || 'み';
        return first + 'ーくん';
    };
    const _convertEscape = Window_Base.prototype.convertEscapeCharacters;
    Window_Base.prototype.convertEscapeCharacters = function(text) {
        return _convertEscape.call(this, text).replace(/\x1bMK/g, () => NV.nickname());
    };

    // バックログに選んだ選択肢も記録
    const _onChoice = Game_Message.prototype.onChoice;
    Game_Message.prototype.onChoice = function(n) {
        if (this._choices && this._choices[n] !== undefined) NV.log('', '▶ ' + this._choices[n]);
        _onChoice.call(this, n);
    };

    // 縦画面：背景/CGは画面上部を覆うよう拡大し中央を切り出す。立ち絵は大きめに寄せて並べる
    const _picUpdate = Sprite_Picture.prototype.update;
    Sprite_Picture.prototype.update = function() {
        _picUpdate.call(this);
        if (!this.visible || !isPortrait()) return;
        const p = this.picture();
        if (!p) return;
        const area = msgTop() + 40;
        if (CHAR_PICS.includes(this._pictureId)) {
            const k = 1.18 * p.scaleX() / 100;
            const cx = 360 + (p.x() + 280 - 640) * 0.5;
            this.x = Math.round(cx - 280 * k);
            this.y = Math.round(p.y() * k + 30);
            this.scale.set(k, k);
        } else {
            const s = area / 720;
            this.x = Math.round((W - 1280 * s) / 2 + p.x() * s);
            this.y = Math.round(p.y() * s);
            this.scale.set(s * p.scaleX() / 100, s * p.scaleY() / 100);
        }
    };

    // 背景クロスフェードの確定（2番→1番へ）
    const _screenUpdate = Game_Screen.prototype.update;
    Game_Screen.prototype.update = function() {
        _screenUpdate.call(this);
        const p2 = this.picture(PIC_BG2);
        if (p2 && p2._duration === 0 && p2._opacity >= 255) {
            this.showPicture(PIC_BG, p2._name, 0, 0, 0, 100, 100, 255, 0);
            this.erasePicture(PIC_BG2);
        }
    };

    // スキップ中は待ち時間を短縮
    const _wait = Game_Interpreter.prototype.wait;
    Game_Interpreter.prototype.wait = function(duration) {
        _wait.call(this, NV.isSkipping() ? Math.min(duration, 2) : duration);
    };
    const _fadeSpeed = Game_Interpreter.prototype.fadeSpeed;
    Game_Interpreter.prototype.fadeSpeed = function() {
        return NV.isSkipping() ? 2 : _fadeSpeed.call(this);
    };

    // ------------------------------------------------------------------
    // コンフィグ（エンディング達成状況はコンフィグに保存＝全セーブ共通）
    // ------------------------------------------------------------------
    const _makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        const c = _makeData.call(this);
        c.nvEndings = this.nvEndings || [];
        c.nvCg = this.nvCg || [];
        c.nvAutoSpeed = this.nvAutoSpeed == null ? 2 : this.nvAutoSpeed;
        c.nvTextSpeed = this.nvTextSpeed == null ? 1 : this.nvTextSpeed;
        return c;
    };
    const _applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(c) {
        _applyData.call(this, c);
        this.nvEndings = c.nvEndings || [];
        this.nvCg = c.nvCg || [];
        this.nvAutoSpeed = c.nvAutoSpeed == null ? 2 : c.nvAutoSpeed;
        this.nvTextSpeed = c.nvTextSpeed == null ? 1 : c.nvTextSpeed;
    };

    // ------------------------------------------------------------------
    // メッセージウィンドウ
    // ------------------------------------------------------------------
    // ウィンドウレイヤーは (W-boxWidth)/2 = 4px ずれているので補正
    Scene_Message.prototype.messageWindowRect = function() {
        const m = isPortrait() ? 16 : 40;
        return new Rectangle(m - 4, msgTop() - 4, W - m * 2, MSG_H);
    };
    Window_Message.prototype.updatePlacement = function() {
        this._positionType = $gameMessage.positionType();
        this.y = msgTop() - 4;
    };
    Window_Message.prototype.newLineX = function() { return 14; };

    const _startMessage = Window_Message.prototype.startMessage;
    Window_Message.prototype.startMessage = function() {
        _startMessage.call(this);
        const name = NV.clean(this, $gameMessage.speakerName());
        const text = NV.clean(this, $gameMessage.allText()).replace(/\n/g, '');
        const b = NV.sys().backlog, last = b[b.length - 1];
        if (!last || last.t !== text || last.n !== name) NV.log(name, text);   // 回転で作り直した時は重複させない
        this._nvLen = text.length;
        this._nvAutoT = 0;
    };

    // 自動改行（禁則処理つき）
    const KINSOKU = '、。，．」』）！？…ー～っゃゅょァィゥェォッャュョ';
    const _processCharacter = Window_Message.prototype.processCharacter;
    Window_Message.prototype.processCharacter = function(textState) {
        const c = textState.text[textState.index];
        if (c && c.charCodeAt(0) >= 0x20 && textState.drawing && !KINSOKU.includes(c)) {
            // この文字と、直後に続く句読点・閉じかっこをまとめて収まるか確認（行末からはみ出さない）
            let run = c;
            for (let k = textState.index + 1; k < textState.text.length; k++) {
                const n = textState.text[k];
                if (!KINSOKU.includes(n)) break;
                run += n;
            }
            const w = this.textWidth(textState.buffer + run);
            if (textState.x + w > this.contents.width - 8 && (textState.buffer.length > 0 || textState.x > textState.startX)) {
                this.flushTextState(textState);
                this.processNewLine(textState);
            }
        }
        _processCharacter.call(this, textState);
    };

    // 文字送り速度（0:1文字/F 1:2文字/F 2:4文字/F 3:一瞬）
    const _updateMessage = Window_Message.prototype.updateMessage;
    Window_Message.prototype.updateMessage = function() {
        const sp = ConfigManager.nvTextSpeed == null ? 1 : ConfigManager.nvTextSpeed;
        if (sp >= 3) this._showFast = true;
        const r = _updateMessage.call(this);
        const extra = [0, 1, 3, 0][sp] || 0;
        for (let i = 0; i < extra; i++) {
            if (!r || !this._textState || this._showFast || this.pause || this._waitCount > 0) break;
            if (this.isEndOfText(this._textState)) break;
            _updateMessage.call(this);
        }
        return r;
    };

    // 短いタップ（押してすぐ離す）でも確実に反応させる
    Window_Message.prototype.isTriggered = function() {
        return Input.isRepeated('ok') || Input.isRepeated('cancel') || TouchInput.isRepeated() || TouchInput.isTriggered();
    };
    Window_Message.prototype.updateShowFast = function() {
        if (NV.isSkipping() || (this.isTriggered() && !NV.hideUI)) this._showFast = true;
    };
    const _updateWait = Window_Message.prototype.updateWait;
    Window_Message.prototype.updateWait = function() {
        if (NV.isSkipping()) this._waitCount = 0;
        return _updateWait.call(this);
    };
    Window_Message.prototype.updateInput = function() {
        if (this.isAnySubWindowActive()) return true;
        if (this.pause) {
            let go = false;
            if (NV.hideUI) return true;
            if (NV.isSkipping()) go = true;
            else if (NV.auto) {
                this._nvAutoT = (this._nvAutoT || 0) + 1;
                const sp = [2.2, 1.6, 1.0, 0.6][ConfigManager.nvAutoSpeed == null ? 2 : ConfigManager.nvAutoSpeed] || 1;
                if (this._nvAutoT >= (60 + (this._nvLen || 0) * 5) * sp) go = true;
            }
            if (!go && this.isTriggered()) go = true;
            if (go) {
                this._nvAutoT = 0;
                Input.update();
                this.pause = false;
                if (!this._textState) this.terminateMessage();
            }
            return true;
        }
        return false;
    };

    // 選択肢ではスキップ解除
    const _choiceStart = Window_ChoiceList.prototype.start;
    Window_ChoiceList.prototype.start = function() {
        NV.skip = false;
        _choiceStart.call(this);
    };
    Window_ChoiceList.prototype.windowWidth = function() {
        return Math.min(W - 40, Math.max(560, Math.min(this.maxChoiceWidth() + this.padding * 2, 900)));
    };
    Window_ChoiceList.prototype.windowX = function() {
        return (Graphics.boxWidth - this.windowWidth()) / 2;
    };
    Window_ChoiceList.prototype.windowY = function() {
        const top = this._messageWindow.y;
        return Math.max(40, top - this.windowHeight() - 58);
    };
    Window_ChoiceList.prototype.itemHeight = function() { return isPortrait() ? 72 : 56; };
    // 1回のタップで決定
    Window_ChoiceList.prototype.onTouchOk = function() {
        const hit = this.hitIndex();
        if (this.isOkEnabled() && hit >= 0) {
            this.select(hit);
            this.processOk();
        }
    };
    Window_ChoiceList.prototype.drawItem = function(index) {
        const rect = this.itemLineRect(index);
        const w = this.textSizeEx(this.commandName(index)).width;
        this.drawTextEx(this.commandName(index), rect.x + (rect.width - w) / 2, rect.y + (this.itemHeight() - 44) / 2, rect.width);
    };

    // ------------------------------------------------------------------
    // 大きなボタン列（タッチ用）。帯全体でタップを受け、押した瞬間に光る
    // ------------------------------------------------------------------
    class Sprite_NVButtons extends Sprite {
        constructor(defs, x, y, totalW, h, font) {
            super(new Bitmap(totalW + 4, h + 4));
            this._defs = defs; this._h = h; this._font = font || 22;
            this._gap = 10;
            this._bw = (totalW - this._gap * (defs.length - 1)) / defs.length;
            this._totalW = totalW;
            this.x = x; this.y = y;
            this._flash = -1; this._t = 0;
            this.redraw();
        }
        redraw() {
            const b = this.bitmap;
            b.clear();
            b.fontSize = this._font;
            this._defs.forEach((d, i) => {
                const x = i * (this._bw + this._gap);
                const lit = this._flash === i;
                const main = d.main;
                const fill = lit ? 'rgba(255,230,200,0.98)' : main ? 'rgba(255,160,80,0.95)' : 'rgba(18,22,48,0.85)';
                roundRect(b, x + 1, 1, this._bw - 2, this._h, 16, fill, 'rgba(255,230,200,0.8)');
                b.textColor = lit || main ? '#2a1400' : '#fff3e6';
                b.outlineWidth = lit || main ? 0 : 3;
                b.drawText(typeof d.label === 'function' ? d.label() : d.label, x, 2, this._bw, this._h, 'center');
            });
            b.outlineWidth = 3;
        }
        update() {
            super.update();
            if (this._t > 0 && --this._t === 0) { this._flash = -1; this.redraw(); }
        }
        hit(tx, ty) {
            const lx = tx - this.x, ly = ty - this.y;
            if (ly < -10 || ly > this._h + 10 || lx < -10 || lx > this._totalW + 10) return null;
            const i = Math.max(0, Math.min(this._defs.length - 1, Math.floor((lx + this._gap / 2) / (this._bw + this._gap))));
            this._flash = i; this._t = 8; this.redraw();
            return this._defs[i];
        }
    }
    window.Sprite_NVButtons = Sprite_NVButtons;

    // ------------------------------------------------------------------
    // 名前入力：顔グラなし・大きなマス・「1文字消す／もとに戻す／かな⇔カナ／決定」ボタン
    // ------------------------------------------------------------------
    Window_NameEdit.prototype.faceWidth = function() { return 0; };
    Window_NameEdit.prototype.itemRect = function(index) {
        const w = this.charWidth();
        return new Rectangle(this.left() + index * w, Math.floor((this.innerHeight - this.lineHeight()) / 2), w, this.lineHeight());
    };
    Window_NameEdit.prototype.charWidth = function() { return this.textWidth('\uff21') + 6; };
    Window_NameInput.prototype.itemHeight = function() { return isPortrait() ? 60 : 44; };
    // 1回のタップで文字を入力
    Window_NameInput.prototype.onTouchOk = function() {
        const hit = this.hitIndex();
        if (hit >= 0) { this.select(hit); this.processOk(); }
    };
    const NAME_LAYOUT = () => isPortrait()
        ? { ew: 696, eh: 110, ey: 150, iy: 272, by: 870, bh: 92, font: 26, ty: 70 }
        : { ew: 760, eh: 96, ey: 76, iy: 180, by: 618, bh: 66, font: 22, ty: 20 };
    Scene_Name.prototype.editWindowRect = function() {
        const L = NAME_LAYOUT();
        return new Rectangle((W - L.ew) / 2 - 4, L.ey - 4, L.ew, L.eh);
    };
    Scene_Name.prototype.inputWindowRect = function() {
        const L = NAME_LAYOUT();
        return new Rectangle((W - L.ew) / 2 - 4, L.iy - 4, L.ew, 9 * Window_NameInput.prototype.itemHeight() + 24);
    };
    const _nameCreate = Scene_Name.prototype.create;
    Scene_Name.prototype.create = function() {
        _nameCreate.call(this);
        const L = NAME_LAYOUT();
        const t = new Sprite(new Bitmap(W, 50));
        t.bitmap.fontSize = isPortrait() ? 30 : 26;
        t.bitmap.drawText('主人公の名前を決めてください', 0, 0, W, 50, 'center');
        t.y = L.ty;
        this.addChild(t);
        const iw = this._inputWindow, ew = this._editWindow;
        this._nvBtns = new Sprite_NVButtons([
            { key: 'back', label: '1文字消す' },
            { key: 'reset', label: 'もとに戻す' },
            { key: 'page', label: () => (iw._page === 0 ? 'カタカナ' : iw._page === 1 ? '英数字' : 'ひらがな') },
            { key: 'ok', label: '決定', main: true },
        ], (W - L.ew) / 2, L.by, L.ew, L.bh, L.font);
        this.addChild(this._nvBtns);
    };
    const _nameUpdate = Scene_Name.prototype.update;
    Scene_Name.prototype.update = function() {
        if (this._nvBtns && TouchInput.isTriggered() && this._inputWindow.active) {
            const d = this._nvBtns.hit(TouchInput.x, TouchInput.y);
            if (d) {
                TouchInput.clear();
                const iw = this._inputWindow, ew = this._editWindow;
                if (d.key === 'back') { if (ew.back()) SoundManager.playCancel(); else SoundManager.playBuzzer(); }
                if (d.key === 'reset') { ew.restoreDefault(); SoundManager.playOk(); }
                if (d.key === 'page') { SoundManager.playCursor(); iw.cursorPagedown(); this._nvBtns.redraw(); }
                if (d.key === 'ok') iw.onNameOk();
            }
        }
        _nameUpdate.call(this);
    };

    // ------------------------------------------------------------------
    // マップ画面：HUD・カード・好感度ポップアップ・メニュー
    // ------------------------------------------------------------------
    Scene_Map.prototype.createButtons = function() {};
    Scene_Map.prototype.updateMenuButton = function() {};
    Scene_Map.prototype.isMenuEnabled = function() {
        if (!$gameSystem.isMenuEnabled()) return false;
        const mw = this._messageWindow;
        if (!$gameMessage.isBusy()) return !$gameMap.isEventRunning();
        return !!(mw && this.nvWaitingInput() && !NV.hideUI);
    };
    // 文章の送り待ち、または選択肢を選んでいる最中（＝プレイヤーの入力待ち）
    Scene_Map.prototype.nvWaitingInput = function() {
        const mw = this._messageWindow;
        if (!mw || !$gameMessage.isBusy()) return false;
        const cw = mw._choiceListWindow;
        if (cw && cw.active && cw.isOpen()) return true;
        return mw.pause && !mw.isAnySubWindowActive();
    };
    Scene_Map.prototype.callMenu = function() {
        SoundManager.playOk();
        NV.auto = false; NV.skip = false;
        SceneManager.push(Scene_NVMenu);
        $gameTemp.clearDestination();
        this._waitCount = 2;
        Input.clear(); TouchInput.clear();
    };
    Scene_Map.prototype.isMapTouchOk = function() { return false; };

    const _createDisplay = Scene_Map.prototype.createDisplayObjects;
    Scene_Map.prototype.createDisplayObjects = function() {
        _createDisplay.call(this);
        this._nvCard = new Sprite_NVCard();
        this.addChildAt(this._nvCard, this.children.indexOf(this._windowLayer));
        this._nvPopLayer = new Sprite();
        this.addChild(this._nvPopLayer);
        if (isPortrait()) {
            const base = new Sprite(new Bitmap(W, H - msgTop() + 40));
            const ctx = base.bitmap.context;
            const g = ctx.createLinearGradient(0, 0, 0, 60);
            g.addColorStop(0, 'rgba(6,8,24,0)');
            g.addColorStop(1, 'rgba(6,8,24,1)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, W, 60);
            ctx.fillStyle = 'rgba(6,8,24,1)'; ctx.fillRect(0, 60, W, H);
            base.bitmap._baseTexture.update();
            base.y = msgTop() - 40;
            this.addChildAt(base, this.children.indexOf(this._nvCard));
        }
        this._nvHud = new Sprite_NVHud();
        this.addChild(this._nvHud);
    };

    const _mapUpdate = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        this.nvPreUpdate();
        _mapUpdate.call(this);
        this.nvPostUpdate();
    };

    Scene_Map.prototype.nvPreUpdate = function() {
        this._nvChoiceActive = this._messageWindow && this._messageWindow.isAnySubWindowActive();
        // 非表示モード中：どこかをタップ/キーで復帰
        if (NV.hideUI) {
            if (TouchInput.isTriggered() || Input.isTriggered('ok') || Input.isTriggered('cancel') || TouchInput.isCancelled()) {
                NV.hideUI = false;
                Input.clear(); TouchInput.clear();
            }
            return;
        }
        if (!this.isActive()) return;
        // HUD ボタン
        if (this._nvHud && this._nvHud.visible && TouchInput.isTriggered()) {
            const key = this._nvHud.hit(TouchInput.x, TouchInput.y);
            if (key) {
                this.nvHudAction(key);
                TouchInput.clear();
                return;
            }
        }
        // キーボードショートカット
        if (Input.isTriggered('pageup') || TouchInput.wheelY < -20) {
            if (this.nvCanUseHud()) this.nvHudAction('log');
        }
        if (Input.isTriggered('shift')) {
            if (this.nvCanUseHud()) this.nvHudAction('auto');
        }
    };
    Scene_Map.prototype.nvCanUseHud = function() {
        return this.nvWaitingInput();
    };
    Scene_Map.prototype.nvHudAction = function(key) {
        switch (key) {
            case 'log':
                if (!this.nvCanUseHud()) { SoundManager.playBuzzer(); return; }
                SoundManager.playOk();
                NV.auto = false; NV.skip = false;
                SceneManager.push(Scene_NVLog);
                break;
            case 'auto':
                NV.auto = !NV.auto; NV.skip = false;
                SoundManager.playCursor();
                break;
            case 'skip':
                NV.skip = !NV.skip; NV.auto = false;
                SoundManager.playCursor();
                break;
            case 'hide':
                if (!$gameMessage.isBusy()) return;
                NV.hideUI = true;
                SoundManager.playCursor();
                break;
            case 'menu':
                if (!this.isMenuEnabled()) { SoundManager.playBuzzer(); return; }
                this.callMenu();
                break;
        }
    };
    Scene_Map.prototype.nvPostUpdate = function() {
        const hidden = NV.hideUI;
        this._messageWindow.visible = !hidden;
        if (this._messageWindow._nameBoxWindow) this._messageWindow._nameBoxWindow.visible = !hidden;
        if (this._messageWindow._choiceListWindow) this._messageWindow._choiceListWindow.visible = !hidden;
        if (this._nvHud) this._nvHud.visible = !hidden && $gameMessage.isBusy();
        // 好感度ポップアップ
        const q = $gameTemp._nvPopups;
        if (q && q.length) {
            while (q.length) {
                const sp = new Sprite_NVHeart(q.shift(), this._nvPopLayer.children.length);
                this._nvPopLayer.addChild(sp);
            }
        }
        for (const c of this._nvPopLayer.children.slice()) {
            if (c.isDone()) this._nvPopLayer.removeChild(c);
        }
    };

    // 角丸四角形
    function roundRect(bmp, x, y, w, h, r, fill, stroke) {
        const ctx = bmp.context;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
        ctx.restore();
        bmp._baseTexture.update();
    }

    // ---- HUD ----
    class Sprite_NVHud extends Sprite {
        constructor() {
            super();
            this._keys = [['log', 'ログ'], ['auto', 'オート'], ['skip', 'スキップ'], ['hide', '隠す'], ['menu', 'メニュー']];
            const L = BAR();
            this._bw = L.bw; this._bh = L.bh; this._gap = L.gap; this._font = L.font;
            const total = this._keys.length * this._bw + (this._keys.length - 1) * this._gap;
            this._total = total;
            this.bitmap = new Bitmap(total + 4, this._bh + 4);
            if (isPortrait()) {
                this.x = Math.round((W - total) / 2);
                this.y = H - 16 - this._bh;
            } else {
                this.x = W - total - 40;
                this.y = msgTop() - this._bh - 10;
            }
            this._state = '';
            this._flash = -1;
            this._flashT = 0;
        }
        update() {
            super.update();
            if (this._flashT > 0 && --this._flashT === 0) { this._flash = -1; this._state = ''; }
            const st = `${NV.auto}${NV.skip}${this._flash}`;
            if (st !== this._state) { this._state = st; this.redraw(); }
        }
        press(i) { this._flash = i; this._flashT = 8; }
        redraw() {
            const b = this.bitmap;
            b.clear();
            b.fontSize = this._font;
            this._keys.forEach(([k, label], i) => {
                const x = i * (this._bw + this._gap);
                const on = (k === 'auto' && NV.auto) || (k === 'skip' && NV.skip);
                const pressed = this._flash === i;
                const fill = pressed ? 'rgba(255,230,200,0.95)' : on ? 'rgba(255,170,90,0.95)' : 'rgba(18,22,48,0.78)';
                roundRect(b, x + 1, 1, this._bw - 2, this._bh, isPortrait() ? 18 : 12, fill, 'rgba(255,230,200,0.75)');
                b.textColor = on || pressed ? '#2a1400' : '#fff3e6';
                b.outlineWidth = on || pressed ? 0 : 3;
                b.drawText(label, x, 2, this._bw, this._bh, 'center');
            });
            b.outlineWidth = 3;
        }
        // ボタン列の帯全体でタップを受け止める（すき間を押しても文字送りにならない）
        hit(tx, ty) {
            const lx = tx - this.x, ly = ty - this.y;
            const pad = isPortrait() ? 12 : 8;
            if (ly < -pad || ly > this._bh + pad || lx < -pad || lx > this._total + pad) return null;
            const i = Math.max(0, Math.min(this._keys.length - 1, Math.floor((lx + this._gap / 2) / (this._bw + this._gap))));
            this.press(i);
            return this._keys[i][0];
        }
    }

    // ---- 日付カード ----
    class Sprite_NVCard extends Sprite {
        constructor() {
            super();
            this.bitmap = new Bitmap(W, 300);
            this.y = H / 2 - 150;
            this.opacity = 0;
            this._cur = null;
        }
        update() {
            super.update();
            const c = $gameTemp._nvCard;
            if (!c) { this.opacity = 0; return; }
            if (c !== this._cur) { this._cur = c; this.draw(c); }
            c.t += NV.isSkipping() ? 6 : 1;
            const fin = 24;
            if (c.t < fin) this.opacity = 255 * c.t / fin;
            else if (c.t > c.dur - fin) this.opacity = 255 * Math.max(0, c.dur - c.t) / fin;
            else this.opacity = 255;
            if (c.t >= c.dur) { $gameTemp._nvCard = null; this.opacity = 0; }
        }
        draw(c) {
            const b = this.bitmap;
            b.clear();
            const ctx = b.context;
            const g = ctx.createLinearGradient(0, 0, W, 0);
            g.addColorStop(0, 'rgba(0,0,20,0)');
            g.addColorStop(0.5, 'rgba(0,0,20,0.55)');
            g.addColorStop(1, 'rgba(0,0,20,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 70, W, 160);
            ctx.fillStyle = 'rgba(255,200,140,0.8)';
            ctx.fillRect(W / 2 - 220, 172, 440, 2);
            b._baseTexture.update();
            b.fontSize = c.title.length > 8 ? 44 : 58;
            b.textColor = '#fff1dc';
            b.outlineColor = 'rgba(80,30,0,0.6)';
            b.outlineWidth = 6;
            b.drawText(c.title, 0, 92, W, 80, 'center');
            b.fontSize = 26;
            b.textColor = '#ffd8b0';
            b.drawText(c.sub, 0, 182, W, 40, 'center');
        }
    }

    // ---- 好感度ハート ----
    class Sprite_NVHeart extends Sprite {
        constructor(name, idx) {
            super();
            this.bitmap = new Bitmap(240, 56);
            const b = this.bitmap;
            roundRect(b, 2, 2, 236, 50, 24, 'rgba(255,255,255,0.88)', COLOR[name]);
            const ctx = b.context;
            ctx.fillStyle = COLOR[name];
            ctx.beginPath();
            const hx = 34, hy = 28;
            ctx.moveTo(hx, hy + 12);
            ctx.bezierCurveTo(hx - 22, hy - 2, hx - 10, hy - 20, hx, hy - 8);
            ctx.bezierCurveTo(hx + 10, hy - 20, hx + 22, hy - 2, hx, hy + 12);
            ctx.fill();
            b._baseTexture.update();
            b.fontSize = 22;
            b.textColor = '#4a2a2a';
            b.outlineWidth = 0;
            b.drawText(`${NAME[name]}  好感度UP`, 58, 6, 176, 44, 'left');
            this.x = W - 280;
            this.y = (isPortrait() ? 40 : 90) + idx * 60;
            this._t = 0;
            this.opacity = 0;
        }
        update() {
            super.update();
            this._t++;
            const t = this._t;
            this.opacity = t < 15 ? t * 17 : (t > 100 ? Math.max(0, 255 - (t - 100) * 10) : 255);
            this.x = W - 280 + Math.max(0, 15 - t) * 3;
            this.y -= t > 100 ? 0.6 : 0;
        }
        isDone() { return this._t > 130; }
    }

    // ------------------------------------------------------------------
    // 画面演出（花火・雨・星のきらめき）
    // ------------------------------------------------------------------
    function dotBitmap(color, r) {
        const s = r * 2;
        const b = new Bitmap(s, s);
        const ctx = b.context;
        const g = ctx.createRadialGradient(r, r, 0, r, r, r);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.25, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
        b._baseTexture.update();
        return b;
    }
    const FW_COLORS = ['rgba(255,160,90,0.9)', 'rgba(140,210,255,0.9)', 'rgba(255,120,180,0.9)', 'rgba(255,230,120,0.9)', 'rgba(190,150,255,0.9)'];

    class Sprite_NVFx extends Sprite {
        constructor() {
            super();
            this._parts = [];
            this._dots = FW_COLORS.map(c => dotBitmap(c, 8));
            this._star = dotBitmap('rgba(220,230,255,0.9)', 6);
            this._streak = new Bitmap(3, 30);
            this._streak.fillRect(1, 0, 1, 30, 'rgba(210,225,245,0.55)');
            this._t = 0;
            this._mode = '';
        }
        spawn(bmp, x, y, vx, vy, life, opts) {
            const s = new Sprite(bmp);
            s.anchor.set(0.5, 0.5);
            s.blendMode = 1;
            s.x = x; s.y = y;
            Object.assign(s, { vx, vy, life, max: life, g: 0, fr: 1 }, opts || {});
            this.addChild(s);
            this._parts.push(s);
            return s;
        }
        update() {
            super.update();
            const mode = $gameSystem ? NV.sys().fx : '';
            if (mode !== this._mode) {
                this._mode = mode;
                if (mode === 'sparkle') {
                    for (let i = 0; i < 46; i++) {
                        const s = this.spawn(this._star, Math.random() * W, Math.random() * H * 0.8, (Math.random() - 0.5) * 0.2, -0.05 - Math.random() * 0.15, 99999, { tw: Math.random() * 6.28, kind: 'sparkle' });
                        s.scale.set(0.4 + Math.random() * 0.8);
                    }
                }
            }
            this._t++;
            if (mode === 'fireworks' && this._t % 70 === 1) this.burst();
            if (mode === 'rain') {
                for (let i = 0; i < 4; i++) this.spawn(this._streak, Math.random() * (W + 200), -30, -3, 22 + Math.random() * 6, 40, { kind: 'rain', rotation: 0.13 });
            }
            for (const p of this._parts) {
                p.x += p.vx; p.y += p.vy;
                p.vy += p.g; p.vx *= p.fr; p.vy *= p.fr;
                p.life--;
                if (p.kind === 'sparkle') {
                    p.tw += 0.05;
                    p.opacity = 120 + 120 * Math.sin(p.tw);
                    if (mode !== 'sparkle') p.life = 0;
                    if (p.y < -10) p.y = H * 0.8;
                } else if (p.kind === 'fw') {
                    p.opacity = 255 * Math.min(1, p.life / (p.max * 0.5));
                } else if (p.kind === 'rain') {
                    if (mode !== 'rain') p.life = 0;
                }
            }
            this._parts = this._parts.filter(p => {
                if (p.life <= 0 || p.y > H + 40) { this.removeChild(p); return false; }
                return true;
            });
        }
        burst() {
            const x = 160 + Math.random() * (W - 320);
            const y = 70 + Math.random() * 220;
            const bmp = this._dots[Math.floor(Math.random() * this._dots.length)];
            const n = 44;
            const sp = 2.6 + Math.random() * 1.6;
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2;
                const v = sp * (0.85 + Math.random() * 0.25);
                const s = this.spawn(bmp, x, y, Math.cos(a) * v, Math.sin(a) * v, 70 + Math.random() * 25, { kind: 'fw', g: 0.035, fr: 0.975 });
                s.scale.set(0.9);
            }
            const flash = this.spawn(bmp, x, y, 0, 0, 14, { kind: 'fw' });
            flash.scale.set(4);
            if (!NV.isSkipping()) AudioManager.playSe({ name: 'na_firework', volume: 35, pitch: 90 + Math.floor(Math.random() * 20), pan: Math.floor((x / W - 0.5) * 60) });
        }
    }

    const _createUpper = Spriteset_Base.prototype.createUpperLayer;
    Spriteset_Base.prototype.createUpperLayer = function() {
        _createUpper.call(this);
        if (this instanceof Spriteset_Map) {
            this._nvFx = new Sprite_NVFx();
            this.addChildAt(this._nvFx, this.children.indexOf(this._pictureContainer) + 1);
        }
    };

    // ------------------------------------------------------------------
    // メニュー（セーブ・ロード・バックログ・設定・タイトルへ）
    // ------------------------------------------------------------------
    class Window_NVMenu extends Window_Command {
        makeCommandList() {
            this.addCommand('セーブ', 'save', true);
            this.addCommand('ロード', 'load', DataManager.isAnySavefileExists());
            this.addCommand('バックログ', 'log', true);
            this.addCommand('設定', 'options', true);
            this.addCommand('タイトルへ', 'title', true);
            this.addCommand('ゲームに戻る', 'cancel', true);
        }
        itemTextAlign() { return 'center'; }
        itemHeight() { return isPortrait() ? 76 : 52; }
    }

    class Scene_NVMenu extends Scene_MenuBase {
        create() {
            super.create();
            const ww = isPortrait() ? 460 : 360, wh = 6 * (isPortrait() ? 76 : 52) + 24;
            this._win = new Window_NVMenu(new Rectangle((W - ww) / 2, (H - wh) / 2, ww, wh));
            this._win.setHandler('save', () => SceneManager.push(Scene_Save));
            this._win.setHandler('load', () => SceneManager.push(Scene_Load));
            this._win.setHandler('log', () => SceneManager.push(Scene_NVLog));
            this._win.setHandler('options', () => SceneManager.push(Scene_Options));
            this._win.setHandler('title', () => SceneManager.push(Scene_GameEnd));
            this._win.setHandler('cancel', () => this.popScene());
            this.addWindow(this._win);
        }
        createButtons() {}
        createHelpWindow() {}
    }
    window.Scene_NVMenu = Scene_NVMenu;

    // ロード直後：表示中だった台詞の頭から再開
    const _loadSuccess = Scene_Load.prototype.onLoadSuccess;
    Scene_Load.prototype.onLoadSuccess = function() {
        NV.rewind();
        NV.auto = false; NV.skip = false; NV.hideUI = false;
        _loadSuccess.call(this);
    };
    // セーブ時のヘルプ文・ファイル情報
    const _makeSavefileInfo = DataManager.makeSavefileInfo;
    DataManager.makeSavefileInfo = function() {
        const info = _makeSavefileInfo.call(this);
        const log = NV.sys().backlog;
        const last = log.length ? log[log.length - 1] : null;
        info.nvLine = last ? (last.n ? last.n + '「' : '') + last.t.replace(/^「|」$/g, '').slice(0, 28) : '';
        info.nvDay = $gameSystem._nvDay || '';
        return info;
    };
    Window_SavefileList.prototype.drawContents = function(info, rect) {
        const bottom = rect.y + rect.height;
        this.drawPlaytime(info, rect.x, bottom - this.lineHeight() - 4, rect.width - 8);
        if (info.nvDay) this.drawText(info.nvDay, rect.x + 220, rect.y + 4, rect.width - 230);
        if (info.nvLine) {
            this.changeTextColor(ColorManager.systemColor());
            this.contents.fontSize = 20;
            this.drawText(info.nvLine, rect.x + 220, rect.y + 40, rect.width - 230);
            this.resetFontSettings();
        }
    };
    Window_SavefileList.prototype.maxCols = function() { return 1; };
    Window_SavefileList.prototype.numVisibleRows = function() { return 4; };

    // 設定画面：不要な項目を外し、文字速度・オート速度を追加
    Window_Options.prototype.addGeneralOptions = function() {
        this.addCommand('文字の速さ', 'nvTextSpeed');
        this.addCommand('オートの速さ', 'nvAutoSpeed');
    };
    const TEXT_SPEED = ['ゆっくり', 'ふつう', 'はやい', '一瞬'];
    const AUTO_SPEED = ['ゆっくり', 'ふつう', 'はやい', 'とてもはやい'];
    const _statusText = Window_Options.prototype.statusText;
    Window_Options.prototype.statusText = function(index) {
        const s = this.commandSymbol(index);
        if (s === 'nvTextSpeed') return TEXT_SPEED[this.getConfigValue(s) - 0] || '';
        if (s === 'nvAutoSpeed') return AUTO_SPEED[this.getConfigValue(s)] || '';
        return _statusText.call(this, index);
    };
    const _processOk = Window_Options.prototype.processOk;
    Window_Options.prototype.processOk = function() {
        const s = this.commandSymbol(this.index());
        if (s === 'nvTextSpeed' || s === 'nvAutoSpeed') {
            this.changeValue(s, (this.getConfigValue(s) + 1) % 4);
            return;
        }
        _processOk.call(this);
    };
    const _cursorRight = Window_Options.prototype.cursorRight;
    Window_Options.prototype.cursorRight = function() {
        const s = this.commandSymbol(this.index());
        if (s === 'nvTextSpeed' || s === 'nvAutoSpeed') { this.changeValue(s, Math.min(3, this.getConfigValue(s) + 1)); return; }
        _cursorRight.call(this);
    };
    const _cursorLeft = Window_Options.prototype.cursorLeft;
    Window_Options.prototype.cursorLeft = function() {
        const s = this.commandSymbol(this.index());
        if (s === 'nvTextSpeed' || s === 'nvAutoSpeed') { this.changeValue(s, Math.max(0, this.getConfigValue(s) - 1)); return; }
        _cursorLeft.call(this);
    };
    Scene_Options.prototype.maxCommands = function() { return 7; };

    // ------------------------------------------------------------------
    // バックログ
    // ------------------------------------------------------------------
    class Window_NVLog extends Window_Base {
        constructor(rect) {
            super(rect);
            this._lines = [];
            this.build();
            this._top = Math.max(0, this._lines.length - this.visibleLines());
            this._dragY = null;
            this.refresh();
        }
        lineHeight() { return 34; }
        visibleLines() { return Math.floor(this.innerHeight / this.lineHeight()); }
        build() {
            const maxW = this.innerWidth - (isPortrait() ? 40 : 200);
            this.contents.fontSize = 22;
            for (const e of NV.sys().backlog) {
                let text = e.t;
                const chunks = [];
                let cur = '';
                for (const ch of text) {
                    if (this.textWidth(cur + ch) > maxW && !KINSOKU.includes(ch)) { chunks.push(cur); cur = ''; }
                    cur += ch;
                }
                if (cur) chunks.push(cur);
                if (isPortrait() && e.n) this._lines.push({ n: '', t: e.n, nameLine: true });
                chunks.forEach((c, i) => this._lines.push({ n: !isPortrait() && i === 0 ? e.n : '', t: c, choice: e.t.startsWith('▶') }));
                this._lines.push({ n: '', t: '' });
            }
        }
        refresh() {
            this.contents.clear();
            this.contents.fontSize = 22;
            const lh = this.lineHeight();
            const vis = this.visibleLines();
            for (let i = 0; i < vis; i++) {
                const L = this._lines[this._top + i];
                if (!L) break;
                const y = i * lh;
                if (L.n) {
                    this.changeTextColor('#ffcf9a');
                    this.drawText(L.n, 0, y, 170, 'right');
                }
                const tx = isPortrait() ? 10 : 190;
                this.changeTextColor(L.nameLine ? '#ffcf9a' : L.choice ? '#9fd0ff' : '#ffffff');
                this.drawText(L.t, tx, y, this.innerWidth - tx);
            }
            // スクロールバー
            const total = Math.max(1, this._lines.length);
            const h = this.innerHeight * Math.min(1, vis / total);
            const y = (this.innerHeight - h) * (this._top / Math.max(1, total - vis));
            this.contents.fillRect(this.innerWidth - 6, y, 4, h, 'rgba(255,220,180,0.6)');
        }
        scrollBy(n) {
            const max = Math.max(0, this._lines.length - this.visibleLines());
            const t = Math.max(0, Math.min(max, this._top + n));
            if (t !== this._top) { this._top = t; this.refresh(); }
        }
        update() {
            super.update();
            if (Input.isRepeated('up')) this.scrollBy(-1);
            if (Input.isRepeated('down')) this.scrollBy(1);
            if (Input.isRepeated('pageup')) this.scrollBy(-this.visibleLines());
            if (Input.isRepeated('pagedown')) this.scrollBy(this.visibleLines());
            if (TouchInput.wheelY) this.scrollBy(Math.sign(TouchInput.wheelY) * 3);
            if (TouchInput.isPressed()) {
                if (this._dragY === null) this._dragY = TouchInput.y;
                const dy = TouchInput.y - this._dragY;
                if (Math.abs(dy) >= this.lineHeight()) {
                    this.scrollBy(-Math.trunc(dy / this.lineHeight()));
                    this._dragY = TouchInput.y;
                }
            } else this._dragY = null;
        }
    }

    class Scene_NVLog extends Scene_MenuBase {
        create() {
            super.create();
            const m = isPortrait() ? 12 : 60;
            this._log = new Window_NVLog(new Rectangle(m, 80, W - m * 2, H - (isPortrait() ? 110 : 110)));
            this.addWindow(this._log);
            this._close = new Sprite(new Bitmap(160, 46));
            roundRect(this._close.bitmap, 2, 2, 156, 42, 14, 'rgba(18,22,48,0.85)', 'rgba(255,230,200,0.7)');
            this._close.bitmap.fontSize = 20;
            this._close.bitmap.drawText('閉じる', 0, 2, 160, 42, 'center');
            this._close.x = W - 180; this._close.y = 16;
            this.addChild(this._close);
            this._title = new Sprite(new Bitmap(400, 46));
            this._title.bitmap.fontSize = 26;
            this._title.bitmap.drawText('バックログ', 0, 0, 400, 46, 'left');
            this._title.x = 70; this._title.y = 16;
            this.addChild(this._title);
        }
        createButtons() {}
        update() {
            super.update();
            const t = TouchInput;
            const inClose = t.isTriggered() && t.x >= this._close.x && t.x <= this._close.x + 160 && t.y >= this._close.y && t.y <= this._close.y + 46;
            if (Input.isTriggered('cancel') || t.isCancelled() || inClose || Input.isTriggered('pagedown') && this._log._top >= this._log._lines.length - this._log.visibleLines()) {
                SoundManager.playCancel();
                this.popScene();
            }
        }
    }
    window.Scene_NVLog = Scene_NVLog;

    // ------------------------------------------------------------------
    // タイトル画面
    // ------------------------------------------------------------------
    Scene_Title.prototype.commandWindowRect = function() {
        if (isPortrait()) {
            const ww = 420, wh = 4 * 68 + 24;
            return new Rectangle((W - ww) / 2 - 4, H - wh - 90, ww, wh);
        }
        const ww = 300;
        const wh = this.calcWindowHeight(4, true);
        return new Rectangle(96, 420, ww, wh);
    };
    Window_TitleCommand.prototype.itemHeight = function() {
        return isPortrait() ? 68 : Window_Command.prototype.itemHeight.call(this);
    };
    Window_TitleCommand.prototype.itemTextAlign = function() { return 'center'; };
    const _titleBg = Scene_Title.prototype.createBackground;
    Scene_Title.prototype.createBackground = function() {
        _titleBg.call(this);
        if (isPortrait()) this._backSprite1.bitmap = ImageManager.loadTitle1($dataSystem.title1Name + '_p');
    };
    const _makeTitleCmds = Window_TitleCommand.prototype.makeCommandList;
    Window_TitleCommand.prototype.makeCommandList = function() {
        _makeTitleCmds.call(this);
        this.addCommand('エンディング', 'nvEnd');
    };
    const _titleCreateCmd = Scene_Title.prototype.createCommandWindow;
    Scene_Title.prototype.createCommandWindow = function() {
        _titleCreateCmd.call(this);
        this._commandWindow.setHandler('nvEnd', () => {
            this._commandWindow.close();
            SceneManager.push(Scene_NVEndings);
        });
        this._commandWindow.setBackgroundType(0);
        this._commandWindow.opacity = 200;
    };
    const _titleStart = Scene_Title.prototype.start;
    Scene_Title.prototype.start = function() {
        _titleStart.call(this);
        NV.auto = false; NV.skip = false; NV.hideUI = false;
        const n = (ConfigManager.nvEndings || []).length;
        if (n > 0) {
            const sp = new Sprite(new Bitmap(400, 34));
            sp.bitmap.fontSize = 20;
            sp.bitmap.textColor = '#ffd8b0';
            sp.bitmap.drawText(`エンディング ${n} / ${ENDINGS.length}`, 0, 0, 300, 34, 'left');
            if (isPortrait()) { sp.x = (W - 200) / 2; sp.y = H - (4 * 68 + 24) - 90 - 40; } else { sp.x = 100; sp.y = 384; }
            this.addChild(sp);
        }
    };
    Scene_Title.prototype.adjustBackground = function() {};

    class Window_NVEndings extends Window_Selectable {
        maxItems() { return ENDINGS.length; }
        itemHeight() { return 74; }
        drawItem(i) {
            const r = this.itemLineRect(i);
            if (isPortrait()) {
                const e = ENDINGS[i];
                const got = (ConfigManager.nvEndings || []).includes(e.key);
                this.contents.fontSize = 18;
                this.changeTextColor(COLOR[e.who]);
                this.drawText(`${NAME[e.who]}編　${e.good ? 'GOOD' : 'NORMAL'}`, r.x, r.y - 4, r.width);
                this.resetTextColor();
                this.contents.fontSize = 24;
                this.drawText(got ? `「${e.title}」` : '？？？？？？', r.x + 10, r.y + 24, r.width - 10);
                return;
            }
            const e = ENDINGS[i];
            const got = (ConfigManager.nvEndings || []).includes(e.key);
            this.contents.fontSize = 22;
            this.changeTextColor(COLOR[e.who]);
            this.drawText(`${NAME[e.who]}編`, r.x, r.y + 6, 120);
            this.changeTextColor(e.good ? '#ffe07a' : '#cfd6e6');
            this.drawText(e.good ? 'GOOD' : 'NORMAL', r.x + 120, r.y + 6, 110);
            this.resetTextColor();
            this.contents.fontSize = 26;
            this.drawText(got ? `「${e.title}」` : '？？？？？？', r.x + 240, r.y + 4, r.width - 240);
        }
    }
    class Scene_NVEndings extends Scene_MenuBase {
        create() {
            super.create();
            const ww = Math.min(760, W - 24), wh = 6 * 74 + 24;
            this._w = new Window_NVEndings(new Rectangle((W - ww) / 2, isPortrait() ? 200 : 120, ww, wh));
            this._w.setHandler('cancel', () => this.popScene());
            this._w.setHandler('ok', () => this._w.activate());
            this._w.refresh();
            this._w.activate();
            this._w.select(0);
            this.addWindow(this._w);
            const t = new Sprite(new Bitmap(W, 100));
            t.bitmap.fontSize = 30;
            t.bitmap.drawText('エンディング一覧', 0, 20, W, 44, 'center');
            t.bitmap.fontSize = 18;
            t.bitmap.textColor = '#ffd8b0';
            const got = (ConfigManager.nvEndings || []).length;
            if (isPortrait()) {
                t.bitmap.drawText(`${got} / ${ENDINGS.length}`, 0, 64, W, 30, 'center');
                const h = new Sprite(new Bitmap(W, 80));
                h.bitmap.fontSize = 18; h.bitmap.textColor = '#ffd8b0';
                h.bitmap.drawText('ヒント：一日目の放課後の行き先でルートが決まり、', 0, 0, W, 30, 'center');
                h.bitmap.drawText('そのあとの選択の積み重ねで結末が変わります', 0, 30, W, 30, 'center');
                h.y = 200 + wh + 20;
                this.addChild(h);
            } else {
                t.bitmap.drawText(`${got} / ${ENDINGS.length}　　ヒント：一日目の放課後の行き先でルートが決まり、そのあとの選択の積み重ねで結末が変わります`, 0, 64, W, 30, 'center');
            }
            this.addChild(t);
            this._close = new Sprite(new Bitmap(160, 46));
            roundRect(this._close.bitmap, 2, 2, 156, 42, 14, 'rgba(18,22,48,0.85)', 'rgba(255,230,200,0.7)');
            this._close.bitmap.fontSize = 20;
            this._close.bitmap.drawText('もどる', 0, 2, 160, 42, 'center');
            this._close.x = isPortrait() ? (W - 160) / 2 : W - 220;
            this._close.y = isPortrait() ? H - 120 : 20;
            this.addChild(this._close);
        }
        createButtons() {}
        update() {
            super.update();
            const t = TouchInput;
            if (t.isTriggered() && t.x >= this._close.x && t.x <= this._close.x + 160 && t.y >= this._close.y && t.y <= this._close.y + 46) {
                SoundManager.playCancel();
                this.popScene();
            }
        }
    }

    // 画面右上の「戻る」ボタン類はタッチUI設定に関係なく表示しない（独自ボタンを使う）
    Scene_MenuBase.prototype.createCancelButton = function() {};
    Scene_File.prototype.createButtons = function() {};
    // セーブ／ロード／設定画面にもタップで閉じるボタン
    for (const Cls of [Scene_Save, Scene_Load, Scene_Options, Scene_GameEnd]) {
        const _c = Cls.prototype.create;
        Cls.prototype.create = function() {
            _c.call(this);
            const bw = isPortrait() ? 260 : 160, bh = isPortrait() ? 72 : 46;
            this._nvBack = new Sprite(new Bitmap(bw, bh));
            roundRect(this._nvBack.bitmap, 2, 2, bw - 4, bh - 4, 14, 'rgba(18,22,48,0.85)', 'rgba(255,230,200,0.7)');
            this._nvBack.bitmap.fontSize = isPortrait() ? 26 : 20;
            this._nvBack.bitmap.drawText('もどる', 0, 2, bw, bh - 4, 'center');
            this._nvBack.x = isPortrait() ? (W - bw) / 2 : W - 200;
            this._nvBack.y = isPortrait() ? H - bh - 24 : H - 64;
            this._nvBackW = bw; this._nvBackH = bh;
            this.addChild(this._nvBack);
        };
        const _u = Cls.prototype.update;
        Cls.prototype.update = function() {
            const t = TouchInput;
            if (this._nvBack && t.isTriggered() && t.x >= this._nvBack.x && t.x <= this._nvBack.x + this._nvBackW && t.y >= this._nvBack.y && t.y <= this._nvBack.y + this._nvBackH) {
                TouchInput.clear();
                SoundManager.playCancel();
                this.popScene();
                return;
            }
            _u.call(this);
        };
    }

    // 選択肢・名前入力中はスキップ・オートを無効化
    const _nameStart = Scene_Name.prototype.start;
    Scene_Name.prototype.start = function() {
        NV.auto = false; NV.skip = false;
        _nameStart.call(this);
    };
})();
