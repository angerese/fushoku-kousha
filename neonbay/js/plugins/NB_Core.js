/*:
 * @target MZ
 * @plugindesc ネオンベイ・ハッスル コアシステム（車・射撃・市民・手配度・ミッション・HUD）
 * @author Claude
 * @help
 * NB_Data.js の後に読み込むこと。
 * 操作: 矢印=移動 Shift=ダッシュ Z/Enter=乗る・降りる・話す C/A=攻撃
 *       Q/W=武器切替 X/Esc=メニュー
 */
(() => {
"use strict";
const D = window.NB_DATA;
const NB = (window.NB = {});
NB.L = D.L;

// always fit the screen (browser / phone)
Graphics._defaultStretchMode = function() { return true; };

// ------------------------------------------------------------------ input
Input.keyMapper[67] = "shoot"; // C
Input.keyMapper[65] = "shoot"; // A
Input.gamepadMapper[2] = "shoot";
Input.gamepadMapper[7] = "shift";

// ------------------------------------------------------------------ constants
const WEAPONS = {
    fist: { name: "素手", icon: 3, rate: 20, dmg: 14, ammo: null },
    pistol: { name: "ピストル", icon: 4, rate: 14, dmg: 26, ammo: "pistol", se: "nb_shot" },
    smg: { name: "サブマシンガン", icon: 5, rate: 6, dmg: 15, ammo: "smg", se: "nb_smg", auto: true }
};
const HEAT_LV = [0, 1, 4, 10, 20, 35];
const COP_TARGET = [0, 1, 3, 4, 6, 8];
const PED_IMGS = ["$nb_ped1", "$nb_ped2", "$nb_ped3", "$nb_ped4", "$nb_ped5", "$nb_ped6", "$nb_ped7", "$nb_ped8"];
const CAR_IMGS = ["!$nb_car_red", "!$nb_car_blue", "!$nb_car_white", "!$nb_car_black", "!$nb_car_green", "!$nb_taxi", "!$nb_taxi", "!$nb_truck", "!$nb_car_white", "!$nb_sport"];
const PAINT_IMGS = ["!$nb_car_red", "!$nb_car_blue", "!$nb_car_green", "!$nb_sport", "!$nb_sport2", "!$nb_car_black"];
const DX = { 2: 0, 4: -1, 6: 1, 8: 0 };
const DY = { 2: 1, 4: 0, 6: 0, 8: -1 };
const REV = { 2: 8, 4: 6, 6: 4, 8: 2 };
const rand = n => Math.floor(Math.random() * n);
const pick = a => a[rand(a.length)];

// ------------------------------------------------------------------ state (saved)
NB.newState = () => ({
    mission: 1, inMission: false, obj: null, wanted: 0, heat: 0,
    weapons: ["fist"], ammo: { pistol: 0, smg: 0 }, weapon: "fist",
    car: null, found: [], done: false, intro: false, stats: { down: 0, busted: 0 }
});
NB.st = () => {
    if (!$gameSystem._nb) $gameSystem._nb = NB.newState();
    return $gameSystem._nb;
};

// ------------------------------------------------------------------ world (not saved)
NB.world = null;
NB.resetWorld = function() {
    NB.world = { ents: [], bullets: [], pickups: [], fx: [], spawnT: 0, evade: 0, heartT: {}, arrest: 0, banner: null, seq: null, shootCool: 0, hornCool: 0, bossRef: null };
    for (const p of D.L.parked) NB.spawnCar(p[0], p[1], p[2], "parked", pick(CAR_IMGS.filter(c => c !== "!$nb_truck")));
    NB.refreshPickups();
};
NB.refreshPickups = function() {
    const w = NB.world, st = NB.st();
    w.pickups = w.pickups.filter(p => p.kind === "cash");
    D.L.hearts.forEach((h, i) => { if (!(w.heartT[i] > 0)) w.pickups.push({ kind: "heart", x: h[0], y: h[1], id: i }); });
    D.L.packages.forEach((h, i) => { if (!st.found.includes(i)) w.pickups.push({ kind: "pkg", x: h[0], y: h[1], id: i }); });
};

// tile helpers
NB.region = (x, y) => $gameMap.regionId(x, y);
NB.isSolid = function(tx, ty) {
    if (!$gameMap.isValid(tx, ty)) return true;
    const flags = $gameMap.tilesetFlags();
    for (let z = 1; z < 4; z++) {
        const t = $gameMap.tileId(tx, ty, z);
        if (t && !(flags[t] & 0x10) && (flags[t] & 0x0f) === 0x0f) return true;
    }
    return false;
};
NB.los = function(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1), n = Math.ceil(d * 2);
    const sx = Math.floor(x1), sy = Math.floor(y1), ex = Math.floor(x2), ey = Math.floor(y2);
    for (let i = 1; i < n; i++) {
        const x = x1 + ((x2 - x1) * i) / n, y = y1 + ((y2 - y1) * i) / n;
        const tx = Math.floor(x), ty = Math.floor(y);
        if ((tx === sx && ty === sy) || (tx === ex && ty === ey)) continue;
        if (NB.isSolid(tx, ty)) return false;
    }
    return true;
};
NB.pdist = (e) => Math.hypot(e._realX - $gamePlayer._realX, e._realY - $gamePlayer._realY);
NB.entAt = function(x, y, except) {
    if (!NB.world) return null;
    for (const e of NB.world.ents) {
        if (e !== except && !e.downed && !e.dead && e._x === x && e._y === y) return e;
    }
    return null;
};
NB.dirTo = function(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 6 : 4;
    return dy > 0 ? 2 : 8;
};

// ------------------------------------------------------------------ entity
class NB_Ent extends Game_Character {
    constructor(kind, x, y, img, opt) {
        super();
        opt = opt || {};
        this.kind = kind; // ped cop thug boss car pcar parked
        this.locate(x, y);
        this.setImage(img, 0);
        this.setDirection(opt.dir || 2);
        this.group = opt.group || null;
        this.hp = opt.hp || { ped: 20, cop: 40, thug: 45, boss: 700, car: 90, pcar: 110, parked: 90 }[kind];
        this.maxHp = this.hp;
        this.aggro = !!opt.aggro;
        this.t = rand(60);
        this.cool = 60 + rand(60);
        this.flee = 0;
        this.downed = 0;
        this.flash = 0;
        this.blocked = 0;
        this.plan = null;
        this.name = opt.name || null;
        this.setMoveSpeed({ ped: 3, cop: 4, thug: 4, boss: 3.8, car: 4.2, pcar: 5.1, parked: 4 }[kind]);
        if (this.isCar()) this.setStepAnime(kind === "pcar");
        this._priorityType = 1;
    }
    isCar() { return this.kind === "car" || this.kind === "pcar" || this.kind === "parked"; }
    isSoft() { return !this.isCar(); }
    isHostile() {
        if (this.kind === "thug" || this.kind === "boss") return this.aggro;
        if (this.kind === "cop" || this.kind === "pcar") return NB.st().wanted > 0;
        return false;
    }
    isPolice() { return this.kind === "cop" || this.kind === "pcar"; }
    allowed(x, y) {
        const r = $gameMap.regionId(x, y);
        if (this.kind === "ped") return r === 1;
        if (this.kind === "car") return r === 2 || r === 4 || r === 6 || r === 8 || r === 5;
        return true;
    }
    canPass(x, y, d) {
        const x2 = $gameMap.roundXWithDirection(x, d), y2 = $gameMap.roundYWithDirection(y, d);
        if (!$gameMap.isValid(x2, y2) || !this.allowed(x2, y2)) return false;
        return Game_Character.prototype.canPass.call(this, x, y, d);
    }
    isCollidedWithCharacters(x, y) {
        if (Game_Character.prototype.isCollidedWithCharacters.call(this, x, y)) return true;
        if ($gamePlayer.pos(x, y)) return true;
        return !!NB.entAt(x, y, this);
    }
    searchLimit() { return 14; }
    cx() { return this._realX + 0.5; }
    cy() { return this._realY + (this.isCar() ? 0.5 : 0.35); }
}
window.NB_Ent = NB_Ent;

NB.spawn = function(kind, x, y, img, opt) {
    const e = new NB_Ent(kind, x, y, img, opt);
    NB.world.ents.push(e);
    return e;
};
NB.spawnCar = function(x, y, dir, kind, img) {
    return NB.spawn(kind, x, y, img || pick(CAR_IMGS), { dir: dir });
};

// ------------------------------------------------------------------ player hooks
const _GP_refresh = Game_Player.prototype.refresh;
Game_Player.prototype.refresh = function() {
    _GP_refresh.call(this);
    const st = $gameSystem && $gameSystem._nb;
    if (st && st.car) this.setImage(st.car, 0);
};
const _GP_realMoveSpeed = Game_Player.prototype.realMoveSpeed;
Game_Player.prototype.realMoveSpeed = function() {
    if (NB.st().car) return 5.5;
    return _GP_realMoveSpeed.call(this);
};
const _GP_canMove = Game_Player.prototype.canMove;
Game_Player.prototype.canMove = function() {
    if (NB.world && NB.world.seq) return false;
    return _GP_canMove.call(this);
};
const _GP_executeMove = Game_Player.prototype.executeMove;
Game_Player.prototype.executeMove = function(d) {
    NB._realMove = true;
    this._nbTryDir = d;
    _GP_executeMove.call(this, d);
    NB._realMove = false;
};
const _GP_collide = Game_Player.prototype.isCollidedWithCharacters;
Game_Player.prototype.isCollidedWithCharacters = function(x, y) {
    if (_GP_collide.call(this, x, y)) return true;
    const e = NB.entAt(x, y, null);
    if (!e) return false;
    if (NB.st().car && e.isSoft()) {
        if (NB._realMove) NB.runOver(e);
        return false;
    }
    if (NB._realMove && NB.st().car && e.isCar()) {
        // shove the other car out of the way
        const d = this._nbTryDir || this.direction();
        if (!e.isMoving() && e.canPass(e.x, e.y, d) || (!e.isMoving() && Game_Character.prototype.canPass.call(e, e.x, e.y, d))) {
            const sp = e.moveSpeed();
            e.setMoveSpeed(5.5);
            e.moveStraight(d);
            e.setMoveSpeed(sp);
            e.shoved = 20;
        }
        if (NB.world.hornCool <= 0) {
            AudioManager.playSe({ name: "nb_crash", volume: 60, pitch: 120, pan: 0 });
            NB.world.hornCool = 30;
            NB.hurt(e, 6, "bump");
        }
    }
    return true;
};
const _GP_triggerButton = Game_Player.prototype.triggerButtonAction;
Game_Player.prototype.triggerButtonAction = function() {
    if (Input.isTriggered("ok") && NB.st().car) {
        NB.exitCar();
        return true;
    }
    if (_GP_triggerButton.call(this)) return true;
    if (Input.isTriggered("ok") && NB.tryEnterCar()) return true;
    return false;
};
const _GP_checkTouch = Game_Player.prototype.checkEventTriggerTouch;
Game_Player.prototype.checkEventTriggerTouch = function(x, y) {
    if (NB.st().car) return;
    _GP_checkTouch.call(this, x, y);
};

NB.tryEnterCar = function() {
    const p = $gamePlayer;
    const fx = p.x + DX[p.direction()], fy = p.y + DY[p.direction()];
    let best = null, bd = 99;
    for (const e of NB.world.ents) {
        if (!e.isCar() || e.downed || e.dead) continue;
        let d = Math.hypot(e._realX - p._realX, e._realY - p._realY);
        if (e._x === fx && e._y === fy) d -= 0.5;
        if (d < 1.6 && d < bd) { bd = d; best = e; }
    }
    if (!best) return false;
    const e = best;
    if (e.kind === "car") {
        NB.spawn("ped", e._x, e._y, pick(PED_IMGS), {}).flee = 300;
        if (NB.copsNear(10)) NB.addHeat(1);
    }
    if (e.kind === "pcar") NB.addHeat(6);
    NB.removeEnt(e);
    p.locate(e._x, e._y);
    p.setDirection(e.direction());
    NB.st().car = e.characterName();
    p.setImage(e.characterName(), 0);
    AudioManager.playSe({ name: "nb_door", volume: 80, pitch: 100, pan: 0 });
    AudioManager.playSe({ name: "nb_engine", volume: 60, pitch: 100, pan: 0 });
    return true;
};
NB.exitCar = function() {
    const p = $gamePlayer, st = NB.st();
    const d0 = p.direction();
    const order = d0 === 2 || d0 === 8 ? [4, 6, d0, REV[d0]] : [8, 2, d0, REV[d0]];
    st.car = st.car || "!$nb_car_red";
    for (const d of order) {
        const x2 = p.x + DX[d], y2 = p.y + DY[d];
        if (p.isMapPassable(p.x, p.y, d) && !NB.entAt(x2, y2, null) && !$gameMap.eventsXyNt(x2, y2).some(ev => ev.isNormalPriority())) {
            const car = NB.spawnCar(p.x, p.y, d0, "parked", st.car);
            car.mine = true;
            st.car = null;
            p.refresh();
            p.setDirection(d);
            p.setThrough(true);
            p.moveStraight(d);
            p.setThrough(false);
            AudioManager.playSe({ name: "nb_door", volume: 80, pitch: 90, pan: 0 });
            return true;
        }
    }
    AudioManager.playSe({ name: "nb_buzzer", volume: 60, pitch: 100, pan: 0 });
    return false;
};

// ------------------------------------------------------------------ crimes & wanted
NB.copsNear = function(r) {
    return NB.world.ents.some(e => e.isPolice() && !e.downed && NB.pdist(e) < r);
};
NB.addHeat = function(n) {
    const st = NB.st();
    st.heat += n;
    let lv = 0;
    for (let i = 1; i < HEAT_LV.length; i++) if (st.heat >= HEAT_LV[i]) lv = i;
    if (lv > st.wanted) {
        st.wanted = Math.min(5, lv);
        AudioManager.playSe({ name: "nb_wanted", volume: 70, pitch: 100, pan: 0 });
    }
    NB.world.evade = 0;
};
NB.setWanted = function(n) {
    const st = NB.st();
    st.wanted = n;
    st.heat = n > 0 ? HEAT_LV[n] : 0;
    NB.world.evade = 0;
    if (n > 0) AudioManager.playSe({ name: "nb_wanted", volume: 70, pitch: 100, pan: 0 });
};
NB.clearWanted = function(msg) {
    const st = NB.st();
    if (st.wanted > 0 && msg) NB.popup(msg, "#7cf");
    st.wanted = 0;
    st.heat = 0;
    for (const e of NB.world.ents) if (e.isPolice()) e.leaving = true;
};

// ------------------------------------------------------------------ damage
NB.runOver = function(e) {
    if (e.downed || e.cast) return;
    AudioManager.playSe({ name: "nb_hit", volume: 80, pitch: 90, pan: 0 });
    NB.hurt(e, 999, "car");
    $gameScreen.startShake(2, 8, 8);
};
NB.hurt = function(e, dmg, src) {
    if (e.downed || e.dead || e.cast) return;
    e.hp -= dmg;
    e.flash = 8;
    const fromPlayer = src === "player" || src === "car";
    if (fromPlayer) {
        if (e.isPolice()) NB.addHeat(e.hp <= 0 ? 6 : 3);
        if (e.kind === "ped") NB.addHeat(e.hp <= 0 ? 2 : 1);
        if (e.kind === "car" && e.hp <= 0) NB.addHeat(2);
        if (e.kind === "thug") e.aggro = true;
        if (e.kind === "ped") e.flee = 400;
    }
    if (e.hp <= 0) {
        if (e.isCar()) return NB.explode(e);
        NB.down(e);
    }
};
NB.down = function(e) {
    e.downed = 1;
    e.setThrough(true);
    AudioManager.playSe({ name: "nb_down", volume: 60, pitch: 100 + rand(30), pan: 0 });
    const cash = { ped: [0.5, 5, 40], cop: [0.6, 20, 40], thug: [0.9, 30, 90], boss: [1, 2000, 2000] }[e.kind];
    if (cash && Math.random() < cash[0]) NB.world.pickups.push({ kind: "cash", x: e._x, y: e._y, amount: cash[1] + rand(cash[2] - cash[1] + 1), life: 1800 });
    NB.scare(e._realX, e._realY, 7);
};
NB.explode = function(e) {
    e.dead = true;
    NB.world.fx.push({ kind: "boom", x: e.cx(), y: e.cy(), t: 0 });
    AudioManager.playSe({ name: "nb_explode", volume: 90, pitch: 90, pan: 0 });
    AudioManager.playSe({ name: "nb_crash", volume: 90, pitch: 70, pan: 0 });
    $gameScreen.startShake(6, 8, 20);
    for (const o of NB.world.ents) {
        if (o !== e && !o.downed && Math.hypot(o.cx() - e.cx(), o.cy() - e.cy()) < 1.8) NB.hurt(o, 60, "boom");
    }
    if (Math.hypot($gamePlayer._realX - e._realX, $gamePlayer._realY - e._realY) < 1.8) NB.damagePlayer(25);
    NB.scare(e._realX, e._realY, 9);
};
NB.scare = function(x, y, r) {
    for (const o of NB.world.ents) if (o.kind === "ped" && !o.downed && Math.hypot(o._realX - x, o._realY - y) < r) o.flee = 360;
};
NB.damagePlayer = function(n) {
    const w = NB.world;
    if (w.seq || $gameMap.isEventRunning()) return;
    if (NB.st().car) n = Math.ceil(n * 0.5);
    const a = $gameParty.leader();
    $gameScreen.startFlash([255, 40, 40, 110], 10);
    AudioManager.playSe({ name: "nb_hit", volume: 70, pitch: 70, pan: 0 });
    if (a.hp - n <= 0) {
        a.setHp(1);
        NB.startSeq("down");
    } else {
        a.setHp(a.hp - n);
    }
};

// ------------------------------------------------------------------ bullets
NB.fire = function(x, y, vx, vy, team, dmg, opt) {
    const l = Math.hypot(vx, vy) || 1, sp = (opt && opt.speed) || 0.55;
    NB.world.bullets.push({ x: x, y: y, vx: (vx / l) * sp, vy: (vy / l) * sp, team: team, dmg: dmg, life: 26 });
};
NB.updateBullets = function() {
    const w = NB.world;
    for (const b of w.bullets) {
        for (let s = 0; s < 2 && b.life > 0; s++) {
            b.x += b.vx / 2;
            b.y += b.vy / 2;
            if (NB.isSolid(Math.floor(b.x), Math.floor(b.y))) {
                b.life = 0;
                w.fx.push({ kind: "spark", x: b.x, y: b.y, t: 0 });
                break;
            }
            if (b.team === "player") {
                for (const e of w.ents) {
                    if (e.downed || e.dead) continue;
                    const r = e.isCar() ? 0.55 : 0.42;
                    if (Math.abs(e.cx() - b.x) < r && Math.abs(e.cy() - b.y) < r + 0.1) {
                        NB.hurt(e, b.dmg, "player");
                        w.fx.push({ kind: "spark", x: b.x, y: b.y, t: 0, c: e.isCar() ? "#ffd" : "#f66" });
                        b.life = 0;
                        break;
                    }
                }
            } else {
                const p = $gamePlayer;
                if (Math.abs(p._realX + 0.5 - b.x) < 0.42 && Math.abs(p._realY + 0.4 - b.y) < 0.5) {
                    NB.damagePlayer(b.dmg);
                    b.life = 0;
                }
            }
        }
        b.life--;
    }
    w.bullets = w.bullets.filter(b => b.life > 0);
};

// ------------------------------------------------------------------ player combat
NB.updatePlayerCombat = function() {
    const w = NB.world, st = NB.st(), p = $gamePlayer;
    if (w.shootCool > 0) w.shootCool--;
    if (w.hornCool > 0) w.hornCool--;
    if (Input.isTriggered("pageup") || Input.isTriggered("pagedown")) {
        const list = st.weapons;
        let i = list.indexOf(st.weapon);
        i = (i + (Input.isTriggered("pagedown") ? 1 : list.length - 1)) % list.length;
        st.weapon = list[i];
        AudioManager.playSe({ name: "nb_cursor", volume: 70, pitch: 100, pan: 0 });
    }
    if (st.car) {
        if (Input.isTriggered("shoot") && w.hornCool <= 0) {
            AudioManager.playSe({ name: "nb_horn", volume: 70, pitch: 100, pan: 0 });
            w.hornCool = 20;
            NB.scare(p._realX, p._realY, 4);
        }
        return;
    }
    const wp = WEAPONS[st.weapon];
    const want = wp.auto ? Input.isPressed("shoot") : Input.isTriggered("shoot") || (Input.isPressed("shoot") && Input._pressedTime > 20);
    if (!want || w.shootCool > 0) return;
    w.shootCool = wp.rate;
    const d = p.direction();
    const px = p._realX + 0.5, py = p._realY + 0.4;
    // auto aim
    let target = null, best = 99;
    for (const e of w.ents) {
        if (e.downed || e.dead || e.kind === "parked") continue;
        const dx = e.cx() - px, dy = e.cy() - py, dist = Math.hypot(dx, dy);
        if (dist > (wp.ammo ? 8 : 1.6) || dist < 0.01) continue;
        const dot = (dx * DX[d] + dy * DY[d]) / dist;
        if (dot < 0.72) continue;
        const score = dist - (e.isHostile() ? 4 : 0) + (e.kind === "car" ? 3 : 0);
        if (score < best && NB.los(px, py, e.cx(), e.cy())) { best = score; target = e; }
    }
    if (!wp.ammo) {
        // punch
        AudioManager.playSe({ name: "nb_punch", volume: 80, pitch: 100 + rand(20), pan: 0 });
        w.fx.push({ kind: "swing", x: px + DX[d] * 0.7, y: py + DY[d] * 0.7, t: 0 });
        if (target) {
            NB.hurt(target, wp.dmg, "player");
            if (!target.downed && target.isSoft() && !target.isMoving()) {
                const ok = target.canPass(target.x, target.y, d);
                if (ok) target.moveStraight(d);
            }
        }
        return;
    }
    if (st.ammo[wp.ammo] <= 0) {
        AudioManager.playSe({ name: "nb_buzzer", volume: 60, pitch: 100, pan: 0 });
        st.weapon = "fist";
        NB.popup("弾切れ！", "#f88");
        return;
    }
    st.ammo[wp.ammo]--;
    AudioManager.playSe({ name: wp.se, volume: 75, pitch: 95 + rand(15), pan: 0 });
    let vx = DX[d], vy = DY[d];
    if (target) { vx = target.cx() - px; vy = target.cy() - py; }
    if (wp.auto) { vx += (Math.random() - 0.5) * 0.12; vy += (Math.random() - 0.5) * 0.12; }
    const sx = px + DX[d] * 0.45, sy = py + DY[d] * 0.45;
    NB.fire(sx, sy, vx, vy, "player", wp.dmg);
    w.fx.push({ kind: "muzzle", x: sx, y: sy, t: 0 });
    NB.scare(p._realX, p._realY, 8);
    // firing a gun near police is a crime
    if (NB.copsNear(8) && st.wanted === 0) NB.addHeat(1);
};

// ------------------------------------------------------------------ AI
NB.updateEnt = function(e) {
    e.update();
    if (e.flash > 0) e.flash--;
    if (e.downed) {
        e.downed++;
        if (e.downed > (e.kind === "boss" ? 9999 : 200)) e.dead = true;
        return;
    }
    if (e.dead) return;
    e.t++;
    if (e.cool > 0) e.cool--;
    switch (e.kind) {
        case "ped": return NB.aiPed(e);
        case "car": return NB.aiTraffic(e);
        case "pcar": return NB.aiPoliceCar(e);
        case "cop": case "thug": case "boss": return NB.aiFighter(e);
    }
};
NB.aiPed = function(e) {
    if (e.isMoving() || e.cast) return;
    if (e.flee > 0) {
        e.flee--;
        e.setMoveSpeed(4.5);
        const p = $gamePlayer;
        const dirs = [2, 4, 6, 8].sort(() => Math.random() - 0.5);
        let bd = 0, bdist = -1;
        for (const d of dirs) {
            if (!e.canPass(e.x, e.y, d)) continue;
            const dist = Math.hypot(e.x + DX[d] - p.x, e.y + DY[d] - p.y);
            if (dist > bdist) { bdist = dist; bd = d; }
        }
        if (bd) e.moveStraight(bd);
        return;
    }
    e.setMoveSpeed(3);
    if (e.t % 40 === 0 || (e.walk > 0)) {
        if (!(e.walk > 0)) { e.walk = 1 + rand(5); e.wdir = pick([2, 4, 6, 8]); }
        if (e.canPass(e.x, e.y, e.wdir)) e.moveStraight(e.wdir); else e.walk = 0;
        e.walk--;
        if (e.walk <= 0 && Math.random() < 0.5) e.walk = 0;
    }
};
NB.interAt = function(x, y) {
    for (const it of D.inters) if (x >= it[0] && x < it[0] + 4 && y >= it[1] && y < it[1] + 4) return it;
    return null;
};
NB.aiTraffic = function(e) {
    if (e.isMoving()) return;
    const r = $gameMap.regionId(e.x, e.y);
    let d = e.direction();
    if (r === 2 || r === 4 || r === 6 || r === 8) {
        d = r;
        e.plan = null;
    } else if (r === 5) {
        if (!e.plan) {
            const it = NB.interAt(e.x, e.y);
            if (it) {
                const exits = NB.exitsOf(it).filter(x => x.d !== REV[d]);
                const pool = [];
                for (const x of exits) { pool.push(x); if (x.d === d) pool.push(x, x); }
                if (pool.length) e.plan = pick(pool);
            }
        }
        if (e.plan) {
            const pv = e.plan;
            if (e.x === pv.px && e.y === pv.py) d = pv.d;
            else {
                const horiz = d === 4 || d === 6;
                if (horiz && e.x !== pv.px) d = pv.px > e.x ? 6 : 4;
                else if (!horiz && e.y !== pv.py) d = pv.py > e.y ? 2 : 8;
                else if (e.x !== pv.px) d = pv.px > e.x ? 6 : 4;
                else d = pv.py > e.y ? 2 : 8;
            }
        }
    } else {
        e.leaving = true;
    }
    if (e.canPass(e.x, e.y, d)) {
        e.moveStraight(d);
        e.blocked = 0;
    } else {
        e.setDirection(d);
        e.blocked++;
        if (e.blocked === 90 && $gamePlayer.x === e.x + DX[d] && $gamePlayer.y === e.y + DY[d] && NB.pdist(e) < 8) {
            AudioManager.playSe({ name: "nb_horn", volume: 40, pitch: 110, pan: 0 });
        }
        if (e.blocked > 240) e.plan = null;
        if (e.blocked > 400 && NB.pdist(e) > 10) e.dead = true;
    }
};
NB._exitCache = {};
NB.exitsOf = function(it) {
    const key = it[0] + "," + it[1];
    if (NB._exitCache[key]) return NB._exitCache[key];
    const [x0, y0] = it, res = [];
    for (let i = 0; i < 4; i++) {
        if ($gameMap.regionId(x0 + i, y0 - 1) === 8) res.push({ px: x0 + i, py: y0, d: 8 });
        if ($gameMap.regionId(x0 + i, y0 + 4) === 2) res.push({ px: x0 + i, py: y0 + 3, d: 2 });
        if ($gameMap.regionId(x0 - 1, y0 + i) === 4) res.push({ px: x0, py: y0 + i, d: 4 });
        if ($gameMap.regionId(x0 + 4, y0 + i) === 6) res.push({ px: x0 + 3, py: y0 + i, d: 6 });
    }
    return (NB._exitCache[key] = res);
};
NB.aiPoliceCar = function(e) {
    const p = $gamePlayer, st = NB.st();
    if (e.isMoving()) return;
    if (e.leaving || st.wanted === 0) {
        e.leaving = true;
        NB.aiTraffic(e);
        return;
    }
    const dist = NB.pdist(e);
    if (!st.car && dist < 3 && e.cool <= 0) {
        // stop and deploy an officer
        for (const d of [2, 4, 6, 8]) {
            const x = e.x + DX[d], y = e.y + DY[d];
            if (e.isMapPassable(e.x, e.y, d) && !NB.entAt(x, y) && !p.pos(x, y)) {
                NB.spawn("cop", x, y, "$nb_cop", { aggro: true });
                break;
            }
        }
        e.cool = 240;
        return;
    }
    if (!st.car && dist < 3) return;
    if (NB.world.evade > 180 && dist > 6) { if (e.t % 8 === 0) e.moveRandom(); return; }
    const d = e.findDirectionTo(p.x, p.y);
    if (d > 0) {
        const nx = e.x + DX[d], ny = e.y + DY[d];
        if (p.pos(nx, ny)) {
            e.setDirection(d);
            if (e.cool <= 0) {
                AudioManager.playSe({ name: "nb_crash", volume: 80, pitch: 100, pan: 0 });
                NB.damagePlayer(st.car ? 5 : 10);
                $gameScreen.startShake(4, 8, 10);
                e.cool = 90;
            }
        } else if (e.canPass(e.x, e.y, d)) {
            e.moveStraight(d);
        } else {
            e.moveRandom();
        }
    }
};
NB.aiFighter = function(e) {
    const p = $gamePlayer, st = NB.st();
    const hostile = e.isHostile();
    const dist = NB.pdist(e);
    if (e.kind === "cop" && (e.leaving || st.wanted === 0)) {
        e.leaving = true;
        if (!e.isMoving() && e.t % 20 === 0) e.moveAwayFromPlayer();
        return;
    }
    if (!hostile) {
        if (!e.isMoving() && e.t % 50 === 0) e.moveRandom();
        if (e.kind === "thug" && dist < 4 && e.group) e.aggro = true;
        return;
    }
    const px = p._realX + 0.5, py = p._realY + 0.4;
    // shooting
    const canShoot = e.kind !== "cop" || st.wanted >= 2;
    const range = e.kind === "boss" ? 9 : 7;
    if (canShoot && e.cool <= 0 && dist < range && NB.los(e.cx(), e.cy(), px, py)) {
        e.setDirection(NB.dirTo(px - e.cx(), py - e.cy()));
        const inacc = e.kind === "boss" ? 0.08 : 0.25;
        const vx = px - e.cx() + (Math.random() - 0.5) * inacc * dist, vy = py - e.cy() + (Math.random() - 0.5) * inacc * dist;
        const dmg = e.kind === "boss" ? 9 : st.wanted >= 4 ? 7 : 5;
        NB.fire(e.cx(), e.cy(), vx, vy, "enemy", dmg, { speed: 0.35 });
        if (e.kind === "boss") {
            const a = Math.atan2(vy, vx);
            for (const da of [-0.28, 0.28]) NB.fire(e.cx(), e.cy(), Math.cos(a + da), Math.sin(a + da), "enemy", dmg, { speed: 0.33 });
            if (e.hp < e.maxHp / 2) for (const da of [-0.56, 0.56]) NB.fire(e.cx(), e.cy(), Math.cos(a + da), Math.sin(a + da), "enemy", dmg, { speed: 0.3 });
        }
        NB.world.fx.push({ kind: "muzzle", x: e.cx(), y: e.cy(), t: 0 });
        if (dist < 12) AudioManager.playSe({ name: "nb_shot", volume: 45, pitch: 80 + rand(20), pan: 0 });
        e.cool = e.kind === "boss" ? (e.hp < e.maxHp / 2 ? 45 : 65) : 70 + rand(50);
    }
    // arrest
    if (e.kind === "cop" && !st.car && dist < 1.2) {
        NB.world.arrest += 2;
        if (NB.world.arrest > 120) NB.startSeq("busted");
    }
    if (e.isMoving()) return;
    if (e.kind === "cop" && NB.world.evade > 180 && dist > 6) { if (e.t % 20 === 0) e.moveRandom(); return; }
    const keep = e.kind === "cop" ? 1 : e.kind === "boss" ? 3 : 2.5;
    if (dist > keep) {
        const d = e.findDirectionTo(p.x, p.y);
        if (d > 0 && e.canPass(e.x, e.y, d)) e.moveStraight(d);
        else if (e.t % 15 === 0) e.moveRandom();
    } else if (e.t % 30 === 0) {
        e.moveRandom();
    } else {
        e.turnTowardPlayer();
    }
};

// ------------------------------------------------------------------ spawning
NB.buildTileLists = function() {
    NB.pedTiles = [];
    NB.laneTiles = [];
    for (let y = 0; y < $gameMap.height(); y++) {
        for (let x = 0; x < $gameMap.width(); x++) {
            const r = $gameMap.regionId(x, y);
            if (r === 1 && $gameMap.isPassable(x, y, 2)) NB.pedTiles.push([x, y]);
            if (r === 2 || r === 4 || r === 6 || r === 8) NB.laneTiles.push([x, y, r]);
        }
    }
};
NB.offscreenSpot = function(list, dmin, dmax) {
    const p = $gamePlayer;
    for (let i = 0; i < 30; i++) {
        const t = pick(list);
        const dx = t[0] - p.x, dy = t[1] - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < dmin || dist > dmax) continue;
        if (Math.abs(dx) < 10 && Math.abs(dy) < 8) continue;
        if (NB.entAt(t[0], t[1]) || p.pos(t[0], t[1])) continue;
        return t;
    }
    return null;
};
NB.updateSpawns = function() {
    const w = NB.world, st = NB.st(), p = $gamePlayer;
    // despawn
    for (const e of w.ents) {
        if (e.group || e.mine || e.cast) continue;
        const d = NB.pdist(e);
        if (e.kind === "parked") { if (d > 45) e.dead = true; continue; }
        if (d > 26 || (e.leaving && d > 16)) e.dead = true;
    }
    w.ents = w.ents.filter(e => !e.dead);
    const count = k => w.ents.filter(e => e.kind === k && !e.downed).length;
    if (count("ped") < 16) {
        const t = NB.offscreenSpot(NB.pedTiles, 10, 18);
        if (t) NB.spawn("ped", t[0], t[1], pick(PED_IMGS), { dir: pick([2, 4, 6, 8]) });
    }
    if (count("car") < 11) {
        const t = NB.offscreenSpot(NB.laneTiles, 10, 20);
        if (t) NB.spawnCar(t[0], t[1], t[2], "car");
    }
    // police
    if (st.wanted > 0 && w.evade < 180) {
        const cops = w.ents.filter(e => e.isPolice() && !e.downed && !e.leaving);
        if (cops.length < COP_TARGET[st.wanted]) {
            const wantCar = st.wanted >= 2 && cops.filter(e => e.kind === "pcar").length < Math.ceil(COP_TARGET[st.wanted] / 2);
            const t = NB.offscreenSpot(wantCar ? NB.laneTiles : NB.pedTiles.concat(NB.laneTiles), 10, 16);
            if (t) {
                if (wantCar) NB.spawn("pcar", t[0], t[1], "!$nb_police_car", { dir: t[2] || 2 });
                else NB.spawn("cop", t[0], t[1], "$nb_cop", { aggro: true });
            }
        }
    }
    // my parked cars limit
    const mine = w.ents.filter(e => e.mine);
    if (mine.length > 3) mine[0].mine = false;
};

// ------------------------------------------------------------------ pickups
NB.updatePickups = function() {
    const w = NB.world, st = NB.st(), p = $gamePlayer;
    for (const k in w.heartT) {
        if (w.heartT[k] > 0 && --w.heartT[k] === 0) NB.refreshPickups();
    }
    for (const pk of w.pickups) {
        if (pk.life !== undefined && --pk.life <= 0) pk.gone = true;
        if (pk.gone || Math.abs(p._realX - pk.x) > 0.6 || Math.abs(p._realY - pk.y) > 0.6) continue;
        if (pk.kind === "cash") {
            $gameParty.gainGold(pk.amount);
            AudioManager.playSe({ name: "nb_coin", volume: 70, pitch: 100, pan: 0 });
            NB.floatText(pk.x, pk.y, "+$" + pk.amount, "#8f8");
            pk.gone = true;
        } else if (pk.kind === "heart") {
            const a = $gameParty.leader();
            if (a.hp >= a.mhp) continue;
            a.setHp(Math.min(a.mhp, a.hp + 50));
            AudioManager.playSe({ name: "nb_heal", volume: 70, pitch: 100, pan: 0 });
            NB.floatText(pk.x, pk.y, "HP+50", "#f9a");
            w.heartT[pk.id] = 3600;
            pk.gone = true;
        } else if (pk.kind === "pkg") {
            st.found.push(pk.id);
            $gameParty.gainGold(500);
            AudioManager.playMe({ name: "nb_start", volume: 80, pitch: 100, pan: 0 });
            pk.gone = true;
            if (st.found.length >= D.L.packages.length) {
                NB.banner("隠しパッケージ コンプリート！", "報酬 $5000 ／ 港に特別な車が届いた", "#c9f");
                $gameParty.gainGold(5000);
                NB.spawnCar(D.L.pier[0] + 1, D.L.pier[1], 2, "parked", "!$nb_sport2").mine = true;
            } else {
                NB.banner("隠しパッケージ " + st.found.length + " / " + D.L.packages.length, "+$500", "#c9f");
            }
        }
    }
    w.pickups = w.pickups.filter(p2 => !p2.gone);
};

// ------------------------------------------------------------------ missions
NB.MISSIONS = {
    1: { title: "足がない", ce: 2 }, 2: { title: "港の荷物", ce: 4 }, 3: { title: "縄張り", ce: 8 },
    4: { title: "ジンを出せ", ce: 10 }, 5: { title: "黒蛇の首", ce: 14 }
};
NB.goto = function(x, y, text, ce, opt) {
    opt = opt || {};
    NB.st().obj = { type: "goto", x: x, y: y, text: text, ce: ce, car: !!opt.car, foot: !!opt.foot, timer: opt.timer ? opt.timer * 60 : 0, r: opt.r || 0 };
};
NB.kill = function(group, text, ce) {
    NB.st().obj = { type: "kill", group: group, text: text, ce: ce };
};
NB.lose = function(text, ce) {
    NB.st().obj = { type: "lose", text: text, ce: ce };
};
NB.spawnGroup = function(group, kind, list, opt) {
    opt = opt || {};
    for (const p of list) {
        const img = kind === "boss" ? "$nb_boss" : kind === "thug" ? pick(["$nb_thug", "$nb_thug2"]) : "$nb_cop";
        let [x, y] = p;
        if (NB.entAt(x, y) || $gamePlayer.pos(x, y)) continue;
        const e = NB.spawn(kind, x, y, img, { group: group, aggro: opt.aggro !== false, name: kind === "boss" ? "蛇島" : null });
        if (kind === "boss") NB.world.bossRef = e;
    }
};
NB.give = function(weapon, ammo) {
    const st = NB.st();
    if (!st.weapons.includes(weapon)) st.weapons.push(weapon);
    if (ammo) st.ammo[weapon] += ammo;
    st.weapon = weapon;
};
NB.hasWeapon = w => NB.st().weapons.includes(w);
NB.canAfford = n => $gameParty.gold() >= n;
NB.complete = function(reward) {
    const st = NB.st();
    const m = NB.MISSIONS[st.mission];
    st.inMission = false;
    st.obj = null;
    st.mission++;
    $gameParty.gainGold(reward);
    AudioManager.playMe({ name: "nb_clear", volume: 90, pitch: 100, pan: 0 });
    NB.banner("MISSION COMPLETE", (m ? "「" + m.title + "」 " : "") + "報酬 $" + reward, "#ffd34a");
    NB.cleanupGroups();
};
NB.cleanupGroups = function() {
    for (const e of NB.world.ents) if (e.group) e.group = null, e.aggro = false;
    NB.world.bossRef = null;
};
NB.failMission = function(reason) {
    const st = NB.st();
    if (!st.inMission) return;
    st.inMission = false;
    st.obj = null;
    for (const e of NB.world.ents) if (e.group) e.dead = true;
    NB.world.bossRef = null;
    AudioManager.playMe({ name: "nb_fail", volume: 90, pitch: 100, pan: 0 });
    NB.banner("MISSION FAILED", reason || "", "#ff5a6a");
};
NB.cast = function(img, dx, dy, dir) {
    const p = $gamePlayer;
    let x = p.x + dx, y = p.y + dy;
    const o = NB.entAt(x, y);
    if (o && !o.cast) NB.removeEnt(o);
    const e = NB.spawn("ped", x, y, img, { dir: dir || 2 });
    e.cast = true;
    e.hp = 9999;
    return e;
};
NB.uncast = function() {
    for (const e of NB.world.ents) if (e.cast) e.dead = true;
    NB.world.ents = NB.world.ents.filter(e => !e.dead);
};
NB.finish = function() {
    NB.st().done = true;
};
NB.groupAlive = g => NB.world.ents.filter(e => e.group === g && !e.downed && !e.dead).length;
NB.updateMission = function() {
    const st = NB.st(), p = $gamePlayer, w = NB.world;
    if (!st.inMission) {
        if (st.done || !NB.MISSIONS[st.mission]) return;
        const [bx, by] = D.L.bar;
        if (p.x === bx && p.y === by && !st.car) {
            st.inMission = true;
            AudioManager.playMe({ name: "nb_start", volume: 80, pitch: 100, pan: 0 });
            $gameTemp.reserveCommonEvent(NB.MISSIONS[st.mission].ce);
        }
        return;
    }
    const o = st.obj;
    if (!o) return;
    let ok = false;
    if (o.type === "goto") {
        const inR = Math.abs(p.x - o.x) <= o.r && Math.abs(p.y - o.y) <= o.r;
        ok = inR && (!o.car || !!st.car) && (!o.foot || !st.car) && !p.isMoving();
        if (inR && o.car && !st.car && !o.warned) { NB.popup("車で来る必要がある", "#fc8"); o.warned = true; }
        if (inR && o.foot && st.car && !o.warned) { NB.popup("車を降りて近づこう", "#fc8"); o.warned = true; }
        if (!inR) o.warned = false;
        if (o.timer > 0) {
            o.timer--;
            if (o.timer === 0) return NB.failMission("時間切れ");
        }
    } else if (o.type === "kill") {
        ok = NB.groupAlive(o.group) === 0;
        const b = w.bossRef;
        if (b && !b.phase2 && b.hp < b.maxHp / 2 && !b.downed) {
            b.phase2 = true;
            NB.popup("蛇島「野郎ども、出てこい！」", "#9f9");
            NB.spawnGroup(o.group, "thug", D.L.m5_adds);
        }
    } else if (o.type === "lose") {
        ok = st.wanted === 0;
    }
    if (ok) {
        st.obj = null;
        $gameTemp.reserveCommonEvent(o.ce);
    }
};
NB.paintShop = function() {
    const st = NB.st(), p = $gamePlayer, [x, y] = D.L.paint;
    if (!st.car || p.x !== x || p.y !== y || p.isMoving()) { NB.world.inPaint = false; return; }
    if (NB.world.inPaint) return;
    NB.world.inPaint = true;
    if (st.wanted === 0) return NB.popup("塗装屋：手配されてる時に来な", "#7cf");
    if ($gameParty.gold() < 300) return NB.popup("塗装には $300 必要", "#f88");
    $gameParty.loseGold(300);
    let img;
    do { img = pick(PAINT_IMGS); } while (img === st.car);
    st.car = img;
    p.setImage(img, 0);
    AudioManager.playSe({ name: "nb_save", volume: 80, pitch: 100, pan: 0 });
    $gameScreen.startFlash([255, 255, 255, 200], 20);
    NB.clearWanted("塗り直して手配を消した (-$300)");
};

// ------------------------------------------------------------------ wanted decay & bgm
NB.updateWanted = function() {
    const st = NB.st(), w = NB.world;
    if (w.arrest > 0) w.arrest--;
    if (st.wanted === 0) return;
    const p = $gamePlayer, px = p._realX + 0.5, py = p._realY + 0.4, r = st.car ? 10 : 8;
    const seen = w.ents.some(e => e.isPolice() && !e.downed && !e.leaving && NB.pdist(e) < r && NB.los(e.cx(), e.cy(), px, py));
    if (seen) w.evade = 0;
    else if (++w.evade > 300 + st.wanted * 90) NB.clearWanted("追跡を振り切った！");
};
NB.desiredBgm = function() {
    const st = NB.st(), w = NB.world;
    if (w.bossRef && !w.bossRef.downed) return "nb_boss";
    if (st.wanted >= 3) return "nb_chase";
    if (st.inMission) return "nb_mission";
    return "nb_city";
};
NB.updateBgm = function() {
    if ($gameMap.isEventRunning() || NB.world.seq || NB.st().bgmLock) return;
    if (Graphics.frameCount % 20) return;
    const want = NB.desiredBgm();
    const cur = AudioManager._currentBgm;
    if (!cur || cur.name !== want) AudioManager.playBgm({ name: want, volume: 70, pitch: 100, pan: 0 });
    const siren = NB.st().wanted >= 2 && NB.copsNear(12);
    const bgs = AudioManager._currentBgs;
    if (siren && (!bgs || bgs.name !== "nb_siren")) AudioManager.playBgs({ name: "nb_siren", volume: 35, pitch: 100, pan: 0 });
    if (!siren && bgs && bgs.name === "nb_siren") AudioManager.stopBgs();
};

// ------------------------------------------------------------------ down / busted sequence
NB.startSeq = function(type) {
    const w = NB.world;
    if (w.seq) return;
    w.seq = { type: type, t: 0 };
    w.bullets = [];
    AudioManager.stopBgs();
    if (type === "down") {
        AudioManager.playSe({ name: "nb_down", volume: 90, pitch: 70, pan: 0 });
        NB.banner("ダウン……", "", "#ff4a5a", 110);
    } else {
        AudioManager.playSe({ name: "nb_wanted", volume: 90, pitch: 80, pan: 0 });
        NB.banner("確保！", "警察に捕まった", "#6ab0ff", 110);
    }
};
NB.updateSeq = function() {
    const w = NB.world, s = w.seq, st = NB.st(), p = $gamePlayer;
    s.t++;
    if (s.t === 70) $gameScreen.startFadeOut(30);
    if (s.t === 105) {
        const failed = st.inMission;
        NB.failMission(s.type === "down" ? "ダウンした" : "逮捕された");
        st.car = null;
        p.refresh();
        const [x, y] = s.type === "down" ? D.L.hosp : D.L.police;
        p.locate(x, y);
        p.setDirection(2);
        $gameParty.leader().setHp($gameParty.leader().mhp);
        const fee = Math.min($gameParty.gold(), s.type === "down" ? 100 : 200);
        $gameParty.loseGold(fee);
        if (s.type === "busted") {
            st.ammo.pistol = Math.floor(st.ammo.pistol / 2);
            st.ammo.smg = Math.floor(st.ammo.smg / 2);
            st.stats.busted++;
        } else st.stats.down++;
        NB.clearWanted();
        w.ents = w.ents.filter(e => e.kind === "parked" && !e.group);
        w.arrest = 0;
        $gameScreen.startFadeIn(30);
        $gameMessage.setSpeakerName("");
        if (s.type === "down") $gameMessage.add("……病院で目を覚ました。\n治療費として $" + fee + " を払った。");
        else $gameMessage.add("……湾岸署から放り出された。\n保釈金 $" + fee + " と、弾の半分を没収された。");
        if (failed) $gameMessage.add("\\C[2]ミッションは失敗した。\\C[0]\nBAR LUNA の M マークからやり直せる。");
    }
    if (s.t >= 140) w.seq = null;
};

// ------------------------------------------------------------------ UI helpers
NB.banner = function(text, sub, color, dur) {
    NB.world.banner = { text: text, sub: sub || "", color: color || "#fff", t: 0, dur: dur || 170 };
};
NB.popup = function(text, color) {
    NB.world.popupMsg = { text: text, color: color || "#fff", t: 0 };
};
NB.floatText = function(x, y, text, color) {
    NB.world.fx.push({ kind: "text", x: x + 0.5, y: y, text: text, color: color, t: 0 });
};

// ------------------------------------------------------------------ main update
NB.update = function(sceneActive) {
    if (!NB.world) return;
    const w = NB.world;
    for (const f of w.fx) f.t++;
    w.fx = w.fx.filter(f => f.t < (f.kind === "text" ? 60 : f.kind === "boom" ? 40 : 12));
    if (w.banner && ++w.banner.t > w.banner.dur) w.banner = null;
    if (w.popupMsg && ++w.popupMsg.t > 150) w.popupMsg = null;
    if (w.seq) {
        NB.updateSeq();
        for (const e of w.ents) e.update();
        return;
    }
    const busy = $gameMap.isEventRunning() || $gameMessage.isBusy() || !sceneActive;
    NB.updateBgm();
    if (busy) return;
    for (const e of w.ents) NB.updateEnt(e);
    w.ents = w.ents.filter(e => !e.dead);
    NB.updateBullets();
    NB.updatePlayerCombat();
    NB.updatePickups();
    NB.updateWanted();
    NB.updateMission();
    NB.paintShop();
    if (++w.spawnT % 20 === 0) NB.updateSpawns();
};
NB.removeEnt = function(e) {
    e.dead = true;
    NB.world.ents = NB.world.ents.filter(o => o !== e);
};

const _GM_update = Game_Map.prototype.update;
Game_Map.prototype.update = function(sceneActive) {
    _GM_update.call(this, sceneActive);
    NB.update(sceneActive);
};
const _GM_setup = Game_Map.prototype.setup;
Game_Map.prototype.setup = function(mapId) {
    _GM_setup.call(this, mapId);
    NB._needWorld = true;
};

// new game: intro
const _SM_start = Scene_Map.prototype.start;
Scene_Map.prototype.start = function() {
    _SM_start.call(this);
    if (!NB.world || NB._needWorld) {
        NB._needWorld = false;
        NB._exitCache = {};
        NB.buildTileLists();
        NB.resetWorld();
        // a loaded game restarts the current mission from the bar
        const st = NB.st();
        if (st.inMission) { st.inMission = false; st.obj = null; }
        if (st.car) $gamePlayer.setImage(st.car, 0);
    }
    const st = NB.st();
    if (!st.intro) {
        st.intro = true;
        $gameTemp.reserveCommonEvent(1);
    }
};
const _DM_setupNewGame = DataManager.setupNewGame;
DataManager.setupNewGame = function() {
    _DM_setupNewGame.call(this);
    NB.world = null;
    NB._needWorld = true;
};
const _DM_extract = DataManager.extractSaveContents;
DataManager.extractSaveContents = function(contents) {
    _DM_extract.call(this, contents);
    NB.world = null;
    NB._needWorld = true;
};

// ------------------------------------------------------------------ sprites
function makeDot(r, color) {
    const b = new Bitmap(r * 2 + 2, r * 2 + 2);
    b.drawCircle(r + 1, r + 1, r, color);
    return b;
}
class Sprite_NBFx extends Sprite {
    constructor() {
        super();
        this.z = 6;
        this._pool = [];
        this._bulletBmp = makeDot(3, "#fff59a");
        this._ebulletBmp = makeDot(3, "#ff7070");
        this._sparkBmp = makeDot(5, "#fff");
        this._muzzleBmp = makeDot(9, "#ffe680");
        this._boomBmp = makeDot(40, "#ff9a30");
        this._iconSet = ImageManager.loadSystem("IconSet");
        this._ring = new Bitmap(96, 48);
        const ctx = this._ring.context;
        ctx.strokeStyle = "#ffd34a"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(48, 24, 40, 16, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "rgba(255,211,74,0.25)"; ctx.fill();
        this._ring._baseTexture.update();
        this._ringR = new Bitmap(96, 48);
        const c2 = this._ringR.context;
        c2.strokeStyle = "#ff4a6a"; c2.lineWidth = 3;
        c2.beginPath(); c2.ellipse(48, 24, 30, 12, 0, 0, Math.PI * 2); c2.stroke();
        this._ringR._baseTexture.update();
        this._ringB = new Bitmap(96, 48);
        const c3 = this._ringB.context;
        c3.strokeStyle = "#6ae0ff"; c3.lineWidth = 4;
        c3.beginPath(); c3.ellipse(48, 24, 40, 16, 0, 0, Math.PI * 2); c3.stroke();
        c3.fillStyle = "rgba(106,224,255,0.2)"; c3.fill();
        this._ringB._baseTexture.update();
        this._textCache = {};
    }
    take(i) {
        let s = this._pool[i];
        if (!s) {
            s = new Sprite();
            s.anchor.x = 0.5; s.anchor.y = 0.5;
            this._pool[i] = s;
            this.addChild(s);
        }
        s.visible = true;
        s.opacity = 255;
        s.scale.x = s.scale.y = 1;
        s.rotation = 0;
        s.setBlendColor([0, 0, 0, 0]);
        s.blendMode = 0;
        return s;
    }
    textBmp(text, color) {
        const k = text + color;
        if (!this._textCache[k]) {
            const b = new Bitmap(220, 32);
            b.fontFace = $gameSystem.mainFontFace();
            b.fontSize = 18; b.outlineWidth = 4; b.outlineColor = "rgba(0,0,0,0.85)"; b.textColor = color;
            b.drawText(text, 0, 0, 220, 32, "center");
            this._textCache[k] = b;
            const keys = Object.keys(this._textCache);
            if (keys.length > 60) delete this._textCache[keys[0]];
        }
        return this._textCache[k];
    }
    update() {
        super.update();
        const w = NB.world;
        if (!w) return;
        const tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
        const sx = x => Math.round($gameMap.adjustX(x) * tw), sy = y => Math.round($gameMap.adjustY(y) * th);
        let i = 0;
        const fc = Graphics.frameCount;
        const st = NB.st();
        // markers
        const markers = [];
        if (!st.inMission && !st.done && NB.MISSIONS[st.mission]) markers.push({ x: D.L.bar[0], y: D.L.bar[1], m: true });
        if (st.obj && st.obj.type === "goto") markers.push({ x: st.obj.x, y: st.obj.y });
        if (st.wanted > 0) markers.push({ x: D.L.paint[0], y: D.L.paint[1], blue: true });
        for (const m of markers) {
            const s = this.take(i++);
            s.bitmap = m.blue ? this._ringB : this._ring;
            s.setFrame(0, 0, 96, 48);
            s.x = sx(m.x + 0.5); s.y = sy(m.y + 0.82);
            s.scale.x = s.scale.y = 0.85 + 0.12 * Math.sin(fc / 10);
            const ic = this.take(i++);
            ic.bitmap = this._iconSet;
            const idx = m.blue ? 11 : 8;
            ic.setFrame((idx % 16) * 32, Math.floor(idx / 16) * 32, 32, 32);
            ic.x = sx(m.x + 0.5); ic.y = sy(m.y) - 18 + Math.sin(fc / 12) * 5;
        }
        if (st.obj && st.obj.type === "kill") {
            for (const e of w.ents) {
                if (e.group !== st.obj.group || e.downed) continue;
                const s = this.take(i++);
                s.bitmap = this._ringR; s.setFrame(0, 0, 96, 48);
                s.x = sx(e._realX + 0.5); s.y = sy(e._realY + 0.85);
                s.scale.x = s.scale.y = 0.8;
            }
        }
        // pickups
        for (const p of w.pickups) {
            const s = this.take(i++);
            s.bitmap = this._iconSet;
            const idx = { cash: 1, heart: 2, pkg: 13 }[p.kind];
            s.setFrame((idx % 16) * 32, Math.floor(idx / 16) * 32, 32, 32);
            s.x = sx(p.x + 0.5); s.y = sy(p.y + 0.5) + Math.sin(fc / 9 + p.x) * 3;
            if (p.life !== undefined && p.life < 240) s.opacity = (fc % 10 < 5) ? 255 : 90;
        }
        // bullets
        for (const b of w.bullets) {
            const s = this.take(i++);
            s.bitmap = b.team === "player" ? this._bulletBmp : this._ebulletBmp;
            s.setFrame(0, 0, 8, 8);
            s.x = sx(b.x); s.y = sy(b.y);
            s.scale.x = s.scale.y = 1.2;
        }
        // fx
        for (const f of w.fx) {
            const s = this.take(i++);
            if (f.kind === "text") {
                s.bitmap = this.textBmp(f.text, f.color);
                s.setFrame(0, 0, 220, 32);
                s.x = sx(f.x); s.y = sy(f.y) - f.t * 0.8;
                s.opacity = 255 - Math.max(0, f.t - 30) * 8;
            } else if (f.kind === "boom") {
                s.bitmap = this._boomBmp; s.setFrame(0, 0, 82, 82);
                s.x = sx(f.x); s.y = sy(f.y);
                s.scale.x = s.scale.y = 0.4 + f.t / 20;
                s.opacity = 255 - f.t * 6;
                s.blendMode = 1;
            } else if (f.kind === "muzzle") {
                s.bitmap = this._muzzleBmp; s.setFrame(0, 0, 20, 20);
                s.x = sx(f.x); s.y = sy(f.y);
                s.opacity = 255 - f.t * 50; s.blendMode = 1;
            } else if (f.kind === "swing") {
                s.bitmap = this._sparkBmp; s.setFrame(0, 0, 12, 12);
                s.x = sx(f.x); s.y = sy(f.y); s.scale.x = s.scale.y = 1 + f.t / 4; s.opacity = 200 - f.t * 18;
            } else {
                s.bitmap = this._sparkBmp; s.setFrame(0, 0, 12, 12);
                s.x = sx(f.x); s.y = sy(f.y);
                s.scale.x = s.scale.y = 0.4 + f.t / 10; s.opacity = 255 - f.t * 20;
                if (f.c) s.setBlendColor([255, 80, 80, 160]);
            }
        }
        for (; i < this._pool.length; i++) this._pool[i].visible = false;
    }
}

const _SSM_createCharacters = Spriteset_Map.prototype.createCharacters;
Spriteset_Map.prototype.createCharacters = function() {
    _SSM_createCharacters.call(this);
    this._nbSprites = new Map();
    this._nbFx = new Sprite_NBFx();
    this._tilemap.addChild(this._nbFx);
};
const _SSM_update = Spriteset_Map.prototype.update;
Spriteset_Map.prototype.update = function() {
    _SSM_update.call(this);
    this.updateNB();
};
Spriteset_Map.prototype.updateNB = function() {
    if (!this._nbSprites || !NB.world) return;
    const alive = new Set(NB.world.ents);
    for (const [e, sp] of this._nbSprites) {
        if (!alive.has(e)) {
            this._tilemap.removeChild(sp);
            this._nbSprites.delete(e);
        }
    }
    for (const e of NB.world.ents) {
        let sp = this._nbSprites.get(e);
        if (!sp) {
            sp = new Sprite_Character(e);
            this._nbSprites.set(e, sp);
            this._tilemap.addChild(sp);
        }
        if (e.downed) {
            sp.rotation = e.direction() === 4 ? -Math.PI / 2 : Math.PI / 2;
            sp.opacity = e.kind === "boss" ? 255 : Math.max(0, 255 - Math.max(0, e.downed - 120) * 3.2);
            sp.setBlendColor([60, 0, 0, 80]);
        } else {
            sp.rotation = 0;
            sp.setBlendColor(e.flash > 0 ? [255, 255, 255, 180] : [0, 0, 0, 0]);
        }
    }
};
const _SC_updateOther = Sprite_Character.prototype.updateOther;
Sprite_Character.prototype.updateOther = function() {
    if (this._character instanceof NB_Ent) {
        this.z = this._character.screenZ();
        if (this._character.downed) this.z = 1;
        return;
    }
    _SC_updateOther.call(this);
};

// ------------------------------------------------------------------ HUD
class Sprite_NBHud extends Sprite {
    constructor() {
        super(new Bitmap(Graphics.width, Graphics.height));
        this._last = "";
        this._iconSet = ImageManager.loadSystem("IconSet");
        this._mini = new Sprite(new Bitmap(D.W * 2, D.H * 2));
        this._mini.x = Graphics.width - D.W * 2 - 8;
        this._mini.y = 8;
        this._mini.opacity = 215;
        this._miniDots = new Sprite(new Bitmap(D.W * 2 + 8, D.H * 2 + 8));
        this._miniDots.x = this._mini.x - 4;
        this._miniDots.y = this._mini.y - 4;
        this.addChild(this._mini);
        this.addChild(this._miniDots);
        this.drawMiniBase();
        this._bannerSprite = new Sprite(new Bitmap(Graphics.width, 140));
        this._bannerSprite.y = 200;
        this.addChild(this._bannerSprite);
        this._lastBanner = null;
        this._hidden = false;
    }
    drawMiniBase() {
        const b = this._mini.bitmap;
        const cols = { r: "#3a3c46", s: "#8e8c96", b: "#5a4a6a", g: "#3f7a3c", w: "#1d4a80", c: "#6e6c66", p: "#8a5a40", x: "#202028" };
        b.fillAll("#101018");
        for (let y = 0; y < D.H; y++) {
            for (let x = 0; x < D.W; x++) {
                const ch = D.mini[y * D.W + x];
                b.fillRect(x * 2, y * 2, 2, 2, cols[ch] || "#000");
            }
        }
        b.strokeRect = null;
        const ctx = b.context;
        ctx.strokeStyle = "#ff5ac8"; ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, b.width - 2, b.height - 2);
        b._baseTexture.update();
    }
    update() {
        super.update();
        if (!NB.world) return;
        const showHud = !$gameMessage.isBusy();
        this.opacity = showHud ? 255 : 120;
        this.updateMiniDots();
        this.refresh();
        this.updateBanner();
    }
    updateMiniDots() {
        const b = this._miniDots.bitmap, fc = Graphics.frameCount;
        if (fc % 4) return;
        b.clear();
        const st = NB.st();
        const dot = (x, y, r, c) => b.drawCircle(4 + x * 2 + 1, 4 + y * 2 + 1, r, c);
        const L = D.L;
        dot(L.gun_door[0], L.gun_door[1] + 1, 3, "#e84a4a");
        dot(L.hosp[0], L.hosp[1], 3, "#ffffff");
        dot(L.paint[0], L.paint[1], 3, "#4ac8ff");
        dot(L.police[0], L.police[1], 3, "#4a6aff");
        if (!st.inMission && !st.done && NB.MISSIONS[st.mission]) dot(L.bar[0], L.bar[1], 4 + (fc % 30 < 15 ? 1 : 0), "#ffd34a");
        if (st.obj && st.obj.type === "goto") dot(st.obj.x, st.obj.y, 4 + (fc % 30 < 15 ? 1 : 0), "#ffd34a");
        for (const e of NB.world.ents) {
            if (e.downed) continue;
            if (e.isPolice() && st.wanted > 0) dot(e._realX, e._realY, 2.5, fc % 16 < 8 ? "#ff3030" : "#3060ff");
            else if (e.group && st.obj && st.obj.type === "kill") dot(e._realX, e._realY, 2.5, "#ff3a5a");
        }
        for (const p of NB.world.pickups) if (p.kind === "pkg") dot(p.x, p.y, 1.5, "#c9f");
        const p = $gamePlayer;
        dot(p._realX, p._realY, 3.5, fc % 20 < 14 ? "#ffffff" : "#ff5ac8");
    }
    refresh() {
        const st = NB.st(), a = $gameParty.leader(), w = NB.world;
        const o = st.obj;
        const timer = o && o.timer ? Math.ceil(o.timer / 60) : -1;
        const wp = WEAPONS[st.weapon];
        const fc = Graphics.frameCount;
        const blink = st.wanted > 0 && fc % (w.evade > 180 ? 80 : 40) < (w.evade > 180 ? 10 : 20);
        const key = [w.evade > 180, $gameParty.gold(), a.hp, st.weapon, wp.ammo ? st.ammo[wp.ammo] : -1, st.wanted, blink, o ? o.text : "", timer, !!st.car,
            w.popupMsg ? w.popupMsg.text + Math.floor(w.popupMsg.t / 10) : "", w.bossRef && !w.bossRef.downed ? w.bossRef.hp : -1, $gameMessage.isBusy()].join("|");
        if (key === this._last) return;
        this._last = key;
        const b = this.bitmap;
        b.clear();
        b.fontFace = $gameSystem.mainFontFace();
        // panel
        b.paintOpacity = 170;
        b.fillRect(8, 8, 250, 92, "#120a1e");
        b.paintOpacity = 255;
        b.fillRect(8, 8, 250, 2, "#ff5ac8");
        // money
        b.fontSize = 26; b.outlineWidth = 4; b.outlineColor = "#000";
        b.textColor = "#7dff8a";
        b.drawText("$" + $gameParty.gold().toLocaleString(), 16, 10, 230, 32, "left");
        // hp bar
        const r = a.hp / a.mhp;
        b.fillRect(16, 46, 150, 12, "#300");
        b.gradientFillRect(16, 46, Math.round(150 * r), 12, r < 0.3 ? "#ff3030" : "#ff5a7a", r < 0.3 ? "#ff8a30" : "#ffa0c0");
        b.fontSize = 14; b.textColor = "#fff";
        b.drawText("HP " + a.hp, 170, 40, 80, 24, "left");
        // weapon
        const idx = wp.icon;
        b.blt(this._iconSet, (idx % 16) * 32, Math.floor(idx / 16) * 32, 32, 32, 16, 64);
        b.fontSize = 18;
        b.textColor = "#fff";
        const ammoTxt = wp.ammo ? wp.name + "  " + st.ammo[wp.ammo] : wp.name;
        b.drawText(st.car ? "運転中（C:クラクション）" : ammoTxt, 54, 66, 200, 26, "left");
        // wanted sirens
        for (let i = 0; i < 5; i++) {
            const on = i < st.wanted;
            const ic = on && blink ? 7 : 6;
            b.paintOpacity = on ? 255 : 110;
            b.blt(this._iconSet, (ic % 16) * 32, Math.floor(ic / 16) * 32, 32, 32, 264 + i * 30, 8);
        }
        b.paintOpacity = 255;
        if (st.wanted > 0) {
            b.fontSize = 14; b.textColor = "#ff8a8a";
            b.drawText(w.evade > 180 ? "見失わせた！ このまま隠れろ…" : "手配度 " + st.wanted + "　見つからずに逃げるか塗装屋へ", 264, 40, 340, 20, "left");
        }
        // objective
        if (o && o.text && !$gameMessage.isBusy()) {
            const y = Graphics.height - 64;
            b.paintOpacity = 180;
            b.fillRect(0, y, Graphics.width, 44, "#0c0616");
            b.paintOpacity = 255;
            b.fillRect(0, y, Graphics.width, 2, "#ffd34a");
            b.fontSize = 22; b.textColor = "#ffe9a0";
            b.drawText("▶ " + o.text + (timer >= 0 ? "　残り " + timer + "秒" : ""), 16, y + 6, Graphics.width - 32, 32, "center");
        } else if (!st.inMission && !st.done && !$gameMessage.isBusy()) {
            const y = Graphics.height - 40;
            b.fontSize = 16; b.textColor = "#ffe9a0";
            b.drawText("次のミッション：BAR LUNA の M マーク（地図の黄色）", 0, y, Graphics.width - 12, 28, "right");
        }
        // popup
        if (w.popupMsg) {
            b.fontSize = 20; b.textColor = w.popupMsg.color;
            b.drawText(w.popupMsg.text, 0, Graphics.height - 112, Graphics.width, 30, "center");
        }
        // boss gauge
        if (w.bossRef && !w.bossRef.downed) {
            const e = w.bossRef, gx = 208, gy = 168;
            b.fontSize = 18; b.textColor = "#9f9";
            b.drawText("黒蛇会 会長　蛇島", gx, gy - 28, 400, 26, "center");
            b.fillRect(gx, gy, 400, 12, "#020");
            b.gradientFillRect(gx, gy, Math.round((400 * e.hp) / e.maxHp), 12, "#3aff6a", "#c0ff4a");
        }
    }
    updateBanner() {
        const bn = NB.world.banner, s = this._bannerSprite;
        if (bn !== this._lastBanner) {
            this._lastBanner = bn;
            const b = s.bitmap;
            b.clear();
            if (bn) {
                b.fontFace = $gameSystem.mainFontFace();
                b.paintOpacity = 170;
                b.gradientFillRect(0, 20, Graphics.width / 2, 100, "rgba(0,0,0,0)", "#0c0616");
                b.gradientFillRect(Graphics.width / 2, 20, Graphics.width / 2, 100, "#0c0616", "rgba(0,0,0,0)");
                b.paintOpacity = 255;
                b.fontSize = 48; b.outlineWidth = 6; b.outlineColor = "#000"; b.textColor = bn.color;
                b.drawText(bn.text, 0, 26, Graphics.width, 56, "center");
                b.fontSize = 22; b.textColor = "#fff";
                b.drawText(bn.sub, 0, 82, Graphics.width, 30, "center");
            }
        }
        if (bn) {
            const t = bn.t;
            s.opacity = t < 15 ? t * 17 : t > bn.dur - 20 ? (bn.dur - t) * 12 : 255;
            s.x = t < 15 ? (15 - t) * 12 : 0;
        }
    }
}
const _SM_createSpriteset = Scene_Map.prototype.createSpriteset;
Scene_Map.prototype.createSpriteset = function() {
    _SM_createSpriteset.call(this);
    this._nbHud = new Sprite_NBHud();
    this.addChild(this._nbHud);
};

Scene_Map.prototype.createButtons = function() {};
Scene_Map.prototype.isMenuCalled = function() {
    return Input.isTriggered("menu") || (TouchInput.isCancelled() && !NB._touchEls);
};

// ------------------------------------------------------------------ menu
Window_MenuCommand.prototype.addMainCommands = function() {};
Window_MenuCommand.prototype.addFormationCommand = function() {};
Window_MenuCommand.prototype.addOriginalCommands = function() {
    this.addCommand("操作説明", "nbHelp", true);
};
const _SMenu_createCommandWindow = Scene_Menu.prototype.createCommandWindow;
Scene_Menu.prototype.createCommandWindow = function() {
    _SMenu_createCommandWindow.call(this);
    this._commandWindow.setHandler("nbHelp", () => {
        $gameTemp.reserveCommonEvent(20);
        SceneManager.pop();
    });
};
Window_MenuStatus.prototype.drawItemImage = function(index) {
    const actor = this.actor(index);
    const rect = this.itemRect(index);
    const bmp = ImageManager.loadCharacter(actor.characterName());
    const pw = bmp.width / 3, ph = bmp.height / 4;
    this.contents.blt(bmp, pw, 0, pw, ph, rect.x + 40, rect.y + 20, pw * 2, ph * 2);
};
Window_MenuStatus.prototype.drawItemStatus = function(index) {
    const st = NB.st();
    const rect = this.itemRect(index);
    const x = rect.x + 180, y = rect.y + 10;
    this.resetTextColor();
    this.contents.fontSize = 26;
    this.drawText("レン", x, y, 300);
    this.contents.fontSize = 20;
    const a = $gameParty.leader();
    const m = NB.MISSIONS[st.mission];
    const lines = [
        "HP " + a.hp + " / " + a.mhp,
        "進行：" + (st.done ? "全ミッション完了！" : "ミッション " + st.mission + "「" + (m ? m.title : "") + "」"),
        "武器：" + st.weapons.map(k => WEAPONS[k].name).join("・"),
        "弾：ピストル " + st.ammo.pistol + " ／ SMG " + st.ammo.smg,
        "隠しパッケージ：" + st.found.length + " / " + D.L.packages.length,
        "ダウン " + st.stats.down + " 回 ／ 逮捕 " + st.stats.busted + " 回"
    ];
    lines.forEach((t, i) => this.drawText(t, x, y + 40 + i * 30, 400));
    this.contents.fontSize = $gameSystem.mainFontSize();
};
Window_MenuStatus.prototype.numVisibleRows = function() { return 1; };
Window_MenuStatus.prototype.maxItems = function() { return 1; };
Window_MenuStatus.prototype.isCurrentItemEnabled = function() { return false; };

// ------------------------------------------------------------------ touch controls
NB.setupTouch = function() {
    if (NB._touchReady) return;
    NB._touchReady = true;
    const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;
    const css = document.createElement("style");
    css.textContent = `
    .nbpad{position:fixed;z-index:100;user-select:none;-webkit-user-select:none;touch-action:none}
    .nbbtn{position:absolute;border-radius:50%;background:rgba(30,16,50,.55);border:2px solid rgba(255,90,200,.8);
      color:#fff;font:bold 16px sans-serif;display:flex;align-items:center;justify-content:center;text-shadow:0 0 4px #000}
    .nbbtn.on{background:rgba(255,90,200,.6)}`;
    document.head.appendChild(css);
    NB._btns = {};
    const mk = (parent, label, key, l, t, size, id) => {
        const b = document.createElement("div");
        b.className = "nbbtn";
        b.textContent = label;
        Object.assign(b.style, { left: l + "px", top: t + "px", width: size + "px", height: size + "px" });
        const on = ev => { ev.preventDefault(); ev.stopPropagation(); Input._currentState[key] = true; b.classList.add("on"); };
        const off = ev => { ev.preventDefault(); ev.stopPropagation(); b.classList.remove("on"); setTimeout(() => { if (!b.classList.contains("on")) Input._currentState[key] = false; }, 60); };
        b.addEventListener("touchstart", on, { passive: false });
        b.addEventListener("touchend", off, { passive: false });
        b.addEventListener("touchcancel", off, { passive: false });
        parent.appendChild(b);
        if (id) NB._btns[id] = b;
    };
    const left = document.createElement("div");
    left.className = "nbpad";
    Object.assign(left.style, { left: "10px", bottom: "10px", width: "170px", height: "170px" });
    mk(left, "▲", "up", 58, 0, 56, "up"); mk(left, "▼", "down", 58, 114, 56, "down");
    mk(left, "◀", "left", 0, 57, 56, "left"); mk(left, "▶", "right", 116, 57, 56, "right");
    const right = document.createElement("div");
    right.className = "nbpad";
    Object.assign(right.style, { right: "10px", bottom: "10px", width: "190px", height: "170px" });
    mk(right, "攻撃", "shoot", 100, 70, 80, "shoot"); mk(right, "乗降\n話す", "ok", 10, 90, 70, "ok");
    mk(right, "武器", "pagedown", 30, 10, 54, "weapon"); mk(right, "走る", "shift", 110, 0, 54, "dash");
    const top = document.createElement("div");
    top.className = "nbpad";
    Object.assign(top.style, { right: "10px", top: "160px", width: "60px", height: "60px" });
    mk(top, "≡", "escape", 0, 0, 52, "menu");
    document.body.appendChild(left);
    document.body.appendChild(right);
    document.body.appendChild(top);
    NB._touchEls = [left, right, top];
    NB.updateTouchMode();
};
// map: full controls / other screens (title, menu, save...): d-pad + 決定 + 戻る
NB.updateTouchMode = function() {
    if (!NB._btns) return;
    const onMap = SceneManager._scene instanceof Scene_Map;
    if (NB._touchMode === onMap) return;
    NB._touchMode = onMap;
    const B = NB._btns;
    for (const id of ["shoot", "weapon", "dash"]) B[id].style.display = onMap ? "flex" : "none";
    B.ok.textContent = onMap ? "乗降\n話す" : "決定";
    B.menu.textContent = onMap ? "≡" : "戻る";
    Object.assign(B.ok.style, onMap ? { left: "10px", top: "90px", width: "70px", height: "70px" } : { left: "100px", top: "70px", width: "80px", height: "80px" });
    Object.assign(B.menu.style, onMap ? { width: "52px", height: "52px" } : { width: "60px", height: "60px" });
    if (!onMap) {
        // 戻るボタンを決定の左下に置く
        B.menu.parentNode.removeChild(B.menu);
        NB._touchEls[1].appendChild(B.menu);
        Object.assign(B.menu.style, { left: "10px", top: "100px" });
    } else {
        B.menu.parentNode.removeChild(B.menu);
        NB._touchEls[2].appendChild(B.menu);
        Object.assign(B.menu.style, { left: "0px", top: "0px" });
    }
};
const _SB_update = Scene_Base.prototype.update;
Scene_Base.prototype.update = function() {
    _SB_update.call(this);
    if (!NB._touchReady && !(this instanceof Scene_Boot)) NB.setupTouch();
    NB.updateTouchMode();
};
// Hold-to-dash on touch "shift" works through Input; always dash allowed.

// ------------------------------------------------------------------ test helpers
NB.debug = {
    tp(x, y) { $gamePlayer.locate(x, y); },
    finishObj() { const o = NB.st().obj; if (o) { NB.st().obj = null; $gameTemp.reserveCommonEvent(o.ce); } },
    killGroup(g) { for (const e of NB.world.ents) if (e.group === g) NB.down(e); }
};
})();
