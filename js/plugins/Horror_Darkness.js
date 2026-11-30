/*:
 * @target MZ
 * @plugindesc [腐蝕校舎] マップを暗闇にし、プレイヤーの周りだけを照らします。
 * @author Claude
 *
 * @param flashlightSwitch
 * @text 懐中電灯スイッチ
 * @desc ONの間、照らす範囲が広くなるスイッチ番号
 * @type switch
 * @default 2
 *
 * @param flashlightRate
 * @text 懐中電灯の倍率
 * @type number
 * @decimals 1
 * @default 1.9
 *
 * @help
 * マップのメモ欄に <dark:半径> と書くと、そのマップが暗闇になります。
 * 例) <dark:110>   … 半径110ピクセルだけ見える
 * 懐中電灯スイッチがONなら半径×倍率まで明るくなります。
 * 光は少しだけゆらぎます。
 *
 * イベントのメモ欄に <light:半径> と書くと、そのイベントの周りも
 * 明るく見えます(セーブポイントの目印など)。画像のないページでは光りません。
 */
(() => {
    const params = PluginManager.parameters("Horror_Darkness");
    const SWITCH_ID = Number(params.flashlightSwitch || 2);
    const RATE = Number(params.flashlightRate || 1.9);

    class Sprite_HorrorDarkness extends Sprite {
        constructor() {
            super();
            this.bitmap = new Bitmap(Graphics.width, Graphics.height);
            this._lastKey = "";
            this._flicker = 0;
            this._count = 0;
        }

        baseRadius() {
            const meta = $dataMap && $dataMap.meta;
            if (!meta || !meta.dark) return 0;
            let r = Number(meta.dark) || 110;
            if ($gameSwitches.value(SWITCH_ID)) r *= RATE;
            return r;
        }

        update() {
            super.update();
            const r0 = this.baseRadius();
            this.visible = r0 > 0;
            if (!this.visible) return;
            this._count++;
            if (this._count % 6 === 0) {
                this._flicker = Math.random() < 0.04 ? -r0 * 0.25 : (Math.random() * 6 - 3);
            }
            const r = Math.max(24, Math.round(r0 + this._flicker));
            const x = Math.round($gamePlayer.screenX());
            const y = Math.round($gamePlayer.screenY() - 20);
            const lights = this.eventLights();
            const key = x + "," + y + "," + r + "|" + lights.map(l => l.join(",")).join(";");
            if (key === this._lastKey) return;
            this._lastKey = key;
            this.redraw(x, y, r, lights);
        }

        eventLights() {
            const list = [];
            for (const e of $gameMap.events()) {
                const m = e.event().meta;
                if (!m || !m.light || e._erased || !e.page()) continue;
                if (!e.characterName() && !e.tileId()) continue;
                list.push([Math.round(e.screenX()), Math.round(e.screenY() - 24), Number(m.light) || 60]);
            }
            return list;
        }

        redraw(x, y, r, lights) {
            const ctx = this.bitmap.context;
            const w = this.bitmap.width;
            const h = this.bitmap.height;
            ctx.save();
            ctx.globalCompositeOperation = "source-over";
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = "rgba(0, 0, 8, 0.95)";
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = "destination-out";
            const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
            g.addColorStop(0, "rgba(0,0,0,1)");
            g.addColorStop(0.55, "rgba(0,0,0,0.85)");
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
            for (const [lx, ly, lr] of lights || []) {
                const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
                lg.addColorStop(0, "rgba(0,0,0,0.9)");
                lg.addColorStop(1, "rgba(0,0,0,0)");
                ctx.fillStyle = lg;
                ctx.beginPath();
                ctx.arc(lx, ly, lr, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
            this.bitmap._baseTexture.update();
        }
    }

    const _createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function() {
        _createLowerLayer.call(this);
        this._horrorDarkness = new Sprite_HorrorDarkness();
        this.addChild(this._horrorDarkness);
    };
})();
