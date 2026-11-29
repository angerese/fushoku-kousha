/*:
 * @target MZ
 * @plugindesc [腐蝕校舎] マップ上のリアルタイム戦闘（殴る・撃つ・避ける）
 * @author Claude
 *
 * @param ammoItem
 * @text 弾薬アイテムID
 * @type item
 * @default 5
 *
 * @param gunSwitch
 * @text 拳銃入手スイッチ
 * @type switch
 * @default 4
 *
 * @param hudSwitch
 * @text HUD表示スイッチ
 * @type switch
 * @default 1
 *
 * @command molotov
 * @text 火炎瓶
 * @desc プレイヤーの周囲の敵にダメージを与えます。
 * @arg damage
 * @type number
 * @default 110
 * @arg radius
 * @type number
 * @default 3
 *
 * @help
 * ■ 敵の作り方
 * イベントのメモ欄に次のように書くと、そのイベントが「敵」になります。
 *   <enemy:hp=70,atk=16,spd=3>
 *
 *   hp      体力
 *   atk     触れたときのダメージ
 *   spd     移動速度(1〜6)   lag  一歩ごとの待ち(フレーム, 既定12)
 *   sight   追いかけ始める距離(既定7)
 *   ranged  直線上にいると飛び道具で攻撃するダメージ (anim=アニメID)
 *   phase2  HPが半分になったら変身する画像 例: SF_Monster:2
 *   phase2spd 変身後の速度   ce  変身時に呼ぶコモンイベント
 *   sw      倒したときONにするスイッチ
 *   drop    倒したときのドロップ 例: 5:40 (アイテム5を40%)
 *   name    HPバーに出す名前
 *
 * 倒すとそのイベントのセルフスイッチAがONになります
 * (2ページ目を「セルフスイッチA」条件の空ページにしておくと消えます)。
 * 画像のないページが選ばれている間は敵として動きません。
 *
 * ■ 操作
 *   決定キー(Z / Space / Enter) … 目の前の敵を殴る
 *   C キー / ゲームパッドX      … 拳銃を撃つ(弾を1つ消費)
 *
 * ■ スクリプト
 *   HorrorAction.molotov(ダメージ, 半径)  … 周囲の敵を炎で攻撃
 */
var HorrorAction = HorrorAction || {};
(() => {
    const P = PluginManager.parameters("Horror_Action");
    const AMMO = Number(P.ammoItem || 5);
    const GUN_SW = Number(P.gunSwitch || 4);
    const HUD_SW = Number(P.hudSwitch || 1);

    Input.keyMapper[67] = "shoot";      // C
    Input.gamepadMapper[2] = "shoot";   // X

    // ------------------------------------------------------------ helpers
    const parseDef = ev => {
        const m = ev.event().meta && ev.event().meta.enemy;
        if (!m || m === true) return null;
        const o = {};
        String(m).split(",").forEach(kv => {
            const [k, v] = kv.split("=").map(s => s && s.trim());
            if (k) o[k] = v !== undefined && v !== "" && !isNaN(Number(v)) ? Number(v) : v;
        });
        o.sight = o.sight || 7;
        o.lag = o.lag === undefined ? 12 : o.lag;
        return o;
    };
    const busy = () => $gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isTransferring();
    const leader = () => $gameParty.leader();
    const popup = (char, text, color) => {
        $gameTemp._horrorPopups = $gameTemp._horrorPopups || [];
        $gameTemp._horrorPopups.push({ x: char._realX, y: char._realY, text, color, life: 50 });
    };
    const se = (name, vol = 90, pitch = 100) => AudioManager.playSe({ name, volume: vol, pitch, pan: 0 });
    const anim = (char, id) => { if (id > 0 && $dataAnimations[id] && Graphics.effekseer) $gameTemp.requestAnimation([char], id); };
    HorrorAction.enemies = () => $gameMap.events().filter(e => e.isHorrorEnemy());

    // ------------------------------------------------------------ enemy state
    Game_Event.prototype.horrorDef = function() {
        if (this._horrorDef === undefined) this._horrorDef = parseDef(this);
        return this._horrorDef;
    };
    Game_Event.prototype.isHorrorEnemy = function() {
        const d = this.horrorDef();
        if (!d || this._erased || !this.page() || this._horrorDead) return false;
        return this.characterName() !== "";
    };
    Game_Event.prototype.horrorInit = function() {
        if (this._hp === undefined) {
            const d = this.horrorDef();
            this._hp = d.hp || 50; this._mhp = this._hp;
            this._atk = d.atk || 10; this._cool = 30; this._stun = 0; this._lagCount = 0;
            this._hpShow = 0; this._phase = 1;
        }
    };

    const _updateSelfMovement = Game_Event.prototype.updateSelfMovement;
    Game_Event.prototype.updateSelfMovement = function() {
        if (this.isHorrorEnemy()) return this.updateHorrorAI();
        _updateSelfMovement.call(this);
    };

    Game_Event.prototype.updateHorrorAI = function() {
        this.horrorInit();
        if (busy() || this._stun > 0 || this.isMoving()) return;
        if (this._lagCount > 0) { this._lagCount--; return; }
        const d = this.horrorDef();
        const px = $gamePlayer.x, py = $gamePlayer.y;
        const dist = Math.abs(this.x - px) + Math.abs(this.y - py);
        if (dist <= 1) { this.turnTowardPlayer(); return; }
        if (dist <= d.sight) {
            const dir = this.findDirectionTo(px, py);
            if (dir > 0) this.moveStraight(dir); else this.moveTowardPlayer();
            if (!this.isMovementSucceeded()) this.moveRandom();
        } else if (Math.random() < 0.02) {
            this.moveRandom();
        }
        this._lagCount = d.lag;
    };

    // ------------------------------------------------------------ per frame logic
    HorrorAction._pCool = 0; HorrorAction._inv = 0; HorrorAction._death = 0;

    HorrorAction.update = function() {
        if (this._pCool > 0) this._pCool--;
        if (this._inv > 0) this._inv--;
        if (this._death > 0) {
            if (--this._death === 0) SceneManager.goto(Scene_Gameover);
            return;
        }
        for (const e of HorrorAction.enemies()) {
            e.horrorInit();
            if (e._stun > 0) e._stun--;
            if (e._cool > 0) e._cool--;
            if (e._hpShow > 0) e._hpShow--;
            if (busy()) continue;
            this.enemyAttack(e);
        }
        // dying fade
        for (const e of $gameMap.events()) {
            if (e._horrorDying > 0) {
                e._horrorDying--;
                e.setOpacity(Math.floor(255 * e._horrorDying / 30));
                if (e._horrorDying === 0) this.finishKill(e);
            }
        }
        if (!busy() && Input.isTriggered("shoot") && SceneManager._scene instanceof Scene_Map) this.shoot();
    };

    HorrorAction.enemyAttack = function(e) {
        const d = e.horrorDef();
        const dx = $gamePlayer.x - e.x, dy = $gamePlayer.y - e.y;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (e._cool > 0 || e._stun > 0) return;
        if (dist === 1) {
            e.turnTowardPlayer();
            this.hurtPlayer(e._atk, e, 16);
            e._cool = 70;
        } else if (d.ranged && (dx === 0 || dy === 0) && dist <= 6 && this.lineClear(e, $gamePlayer)) {
            e.turnTowardPlayer();
            this.hurtPlayer(d.ranged, e, d.anim || 59);
            e._cool = 130;
        }
    };

    HorrorAction.lineClear = function(a, b) {
        const dir = a.x === b.x ? (b.y > a.y ? 2 : 8) : (b.x > a.x ? 6 : 4);
        let x = a.x, y = a.y;
        for (let i = 0; i < 8; i++) {
            if (!$gameMap.isPassable(x, y, dir)) return false;
            x = $gameMap.roundXWithDirection(x, dir); y = $gameMap.roundYWithDirection(y, dir);
            if (x === b.x && y === b.y) return true;
        }
        return false;
    };

    HorrorAction.hurtPlayer = function(base, src, animId) {
        if (this._inv > 0 || this._death > 0) return;
        const a = leader();
        const dmg = Math.max(1, Math.round(base * (0.9 + Math.random() * 0.2)));
        a.gainHp(-dmg);
        anim($gamePlayer, animId);
        popup($gamePlayer, "-" + dmg, "#ff6060");
        se("Damage3", 90, 90);
        $gameScreen.startFlash([255, 0, 0, 150], 20);
        $gameScreen.startShake(4, 8, 12);
        this._inv = 45;
        if (a.hp <= 0) {
            a.addState(1);
            se("Scream", 90, 90);
            $gameScreen.startFlash([255, 0, 0, 255], 60);
            this._death = 70;
        }
    };

    HorrorAction.damageEnemy = function(e, dmg, dir, stun, animId) {
        e.horrorInit();
        dmg = Math.max(1, Math.round(dmg * (0.85 + Math.random() * 0.3)));
        e._hp -= dmg; e._hpShow = 150; e._stun = stun;
        anim(e, animId);
        popup(e, String(dmg), "#ffffff");
        if (e._hp <= 0) return this.kill(e);
        // knockback
        if (dir && e.canPass(e.x, e.y, dir)) e.moveStraight(dir);
        // phase 2
        const d = e.horrorDef();
        if (d.phase2 && e._phase === 1 && e._hp <= e._mhp / 2) {
            e._phase = 2;
            const [name, idx] = String(d.phase2).split(":");
            e.setImage(name, Number(idx || 0));
            if (d.phase2spd) e.setMoveSpeed(d.phase2spd);
            e._atk = Math.round(e._atk * 1.25); e._stun = 60;
            $gameScreen.startFlash([255, 255, 255, 220], 40);
            $gameScreen.startShake(7, 8, 40);
            se("Monster5", 100, 70);
            if (d.ce) $gameTemp.reserveCommonEvent(d.ce);
        }
    };

    HorrorAction.kill = function(e) {
        e._horrorDead = true;
        e._horrorDying = 30;
        se("Collapse1", 90, 80);
    };

    HorrorAction.finishKill = function(e) {
        const d = e.horrorDef();
        $gameSelfSwitches.setValue([$gameMap.mapId(), e.eventId(), "A"], true);
        if (d.drop) {
            const [id, pct] = String(d.drop).split(":").map(Number);
            if (Math.random() * 100 < (pct || 100)) {
                $gameParty.gainItem($dataItems[id], 1);
                se("Item1", 70);
                popup(e, $dataItems[id].name + " +1", "#ffe080");
            }
        }
        if (d.sw) $gameSwitches.setValue(d.sw, true);
        e.setOpacity(255);
    };

    HorrorAction.enemyAt = function(x, y) {
        return HorrorAction.enemies().find(e => e.x === x && e.y === y);
    };

    // ------------------------------------------------------------ player attacks
    HorrorAction.tryMelee = function() {
        const d = $gamePlayer.direction();
        const x = $gameMap.roundXWithDirection($gamePlayer.x, d);
        const y = $gameMap.roundYWithDirection($gamePlayer.y, d);
        const e = this.enemyAt(x, y);
        if (!e) return false;
        if (this._pCool > 0) return true;
        const a = leader();
        se("Blow3", 90, 90);
        this.damageEnemy(e, a.atk * 1.6, d, 40, 1);
        this._pCool = 22;
        return true;
    };

    HorrorAction.shoot = function() {
        if (!$gameSwitches.value(GUN_SW) || this._pCool > 0 || $gamePlayer.isMoving()) return;
        const item = $dataItems[AMMO];
        if ($gameParty.numItems(item) <= 0) {
            se("Buzzer1", 70); popup($gamePlayer, "弾切れ", "#a0a0ff"); this._pCool = 20; return;
        }
        $gameParty.loseItem(item, 1);
        se("Gun1", 90, 100);
        $gameScreen.startFlash([255, 240, 200, 110], 6);
        this._pCool = 32;
        const d = $gamePlayer.direction();
        let x = $gamePlayer.x, y = $gamePlayer.y;
        for (let i = 0; i < 9; i++) {
            if (!$gameMap.isPassable(x, y, d)) break;
            x = $gameMap.roundXWithDirection(x, d); y = $gameMap.roundYWithDirection(y, d);
            const e = this.enemyAt(x, y);
            if (e) { this.damageEnemy(e, 72 + leader().luk * 1.5, d, 50, 111); return; }
            const block = $gameMap.eventsXyNt(x, y).some(ev => ev.isNormalPriority() && ev.characterName());
            if (block) break;
        }
    };

    HorrorAction.molotov = function(dmg, radius) {
        se("Fire2", 100, 90);
        $gameScreen.startFlash([255, 140, 40, 180], 30);
        let hit = 0;
        for (const e of HorrorAction.enemies()) {
            if (Math.abs(e.x - $gamePlayer.x) + Math.abs(e.y - $gamePlayer.y) <= radius) {
                this.damageEnemy(e, dmg, 0, 80, 68); hit++;
            }
        }
        if (!hit) popup($gamePlayer, "……何もいない", "#c0c0c0");
    };

    PluginManager.registerCommand("Horror_Action", "molotov", args => {
        HorrorAction.molotov(Number(args.damage || 110), Number(args.radius || 3));
    });

    const _triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        if (Input.isTriggered("ok") && HorrorAction.tryMelee()) return true;
        return _triggerButtonAction.call(this);
    };

    const _mapUpdate = Scene_Map.prototype.updateMain;
    Scene_Map.prototype.updateMain = function() {
        _mapUpdate.call(this);
        if (this.isActive && this.isActive()) HorrorAction.update();
    };

    const _setupNew = DataManager.setupNewGame;
    DataManager.setupNewGame = function() {
        _setupNew.call(this);
        HorrorAction._pCool = 0; HorrorAction._inv = 0; HorrorAction._death = 0;
    };

    // ------------------------------------------------------------ overlay (HUD / HP bars / popups)
    class Sprite_HorrorOverlay extends Sprite {
        constructor() {
            super();
            this.bitmap = new Bitmap(Graphics.width, Graphics.height);
        }
        update() {
            super.update();
            const b = this.bitmap;
            b.clear();
            if (!$gameSwitches.value(HUD_SW)) return;
            const tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
            // enemy hp bars
            for (const e of HorrorAction.enemies()) {
                if (!(e._hpShow > 0) && !e.horrorDef().name) continue;
                const sx = e.screenX(), sy = e.screenY() - th - 8;
                const w = e.horrorDef().name ? 120 : 40;
                const rate = Math.max(0, e._hp / e._mhp);
                if (e.horrorDef().name) {
                    b.fontSize = 16;
                    b.drawText(e.horrorDef().name, sx - w / 2, sy - 22, w, 20, "center");
                }
                b.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 7, "rgba(0,0,0,0.8)");
                b.fillRect(sx - w / 2, sy, w * rate, 5, rate > 0.5 ? "#c03030" : "#ff5020");
            }
            // popups
            const list = $gameTemp._horrorPopups || [];
            b.fontSize = 22;
            for (const p of list) {
                p.life--;
                const sx = Math.round($gameMap.adjustX(p.x) * tw + tw / 2);
                const sy = Math.round($gameMap.adjustY(p.y) * th - 8 - (50 - p.life) * 0.6);
                b.textColor = p.color;
                b.paintOpacity = Math.min(255, p.life * 10);
                b.drawText(p.text, sx - 80, sy - 24, 160, 28, "center");
            }
            b.paintOpacity = 255;
            b.textColor = "#ffffff";
            $gameTemp._horrorPopups = list.filter(p => p.life > 0);
            // HUD
            const a = leader();
            if (!a) return;
            const x = HorrorAction.touchMode ? Math.round(Graphics.width / 2 - 125) : 12;
            const y = HorrorAction.touchMode ? 14 : Graphics.height - 58;
            b.fillRect(x - 6, y - 6, 262, 52, "rgba(0,0,0,0.55)");
            b.fontSize = 18;
            b.drawText(a.name(), x, y - 4, 64, 24, "left");
            const rate = a.hp / a.mhp;
            b.fillRect(x + 60, y + 4, 110, 10, "#202020");
            b.fillRect(x + 60, y + 4, 110 * rate, 10, rate > 0.5 ? "#40c060" : rate > 0.25 ? "#e0b020" : "#e03030");
            b.fontSize = 16;
            b.drawText(a.hp + "/" + a.mhp, x + 174, y - 3, 76, 22, "right");
            if ($gameSwitches.value(GUN_SW)) {
                b.fontSize = 16;
                b.drawText("弾 × " + $gameParty.numItems($dataItems[AMMO]) + (HorrorAction.touchMode ? "" : "    C:射撃  Z:殴る"), x, y + 20, 250, 22, "left");
            }
        }
    }

    const _createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function() {
        _createLowerLayer.call(this);
        this._horrorOverlay = new Sprite_HorrorOverlay();
        this.addChild(this._horrorOverlay);
    };
})();
