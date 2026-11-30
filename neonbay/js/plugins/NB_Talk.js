/*:
 * @target MZ
 * @plugindesc ネオンベイ・ハッスル 通行人との会話（世間話・道案内・うわさ話）
 * @author Claude
 * @help
 * NB_Core.js の後に読み込むこと。
 * 歩いている市民・警官に正面から Z（決定）で話しかけられる。
 */
(() => {
"use strict";
const NB = window.NB;
const D = window.NB_DATA;
const pick = a => a[Math.floor(Math.random() * a.length)];

// ------------------------------------------------------------ people
const TYPES = {
    "$nb_ped1": { job: "会社員", hello: ["はい？　手短にお願いできます？", "あ、どうも。何か？"],
        chat: ["残業続きでさ……この街のネオン、帰り道にしか見たことないんだ。", "ダウンタウンのらーめん屋、ネオン豚骨ってのが絶品なんだよ。疲れたときはあれに限る。", "最近、会社の前に黒い車がよく停まってるんだ。気味が悪いよ。"] },
    "$nb_ped2": { job: "大学生", hello: ["え、俺？　なになに？", "ちっす。どうしたんすか？"],
        chat: ["バイト先のMART24、エナジードリンクだけはやたら売れるんすよ。", "公園の噴水の前、夜になると路上ライブやってる人がいるんすよ。", "免許取ったばっかなんすけど、この街の運転荒すぎません？"] },
    "$nb_ped3": { job: "ネイリスト", hello: ["なに？　ナンパならお断りだけど。", "あら、いい顔してるじゃない。なに？"],
        chat: ["ネオン街のカラオケ、最近ガラの悪い客ばっかでさ。行かなくなっちゃった。", "BAR LUNA のママ、超キレイなんだけど目が笑ってないのよね。", "この街で一番映えるのは、港から見る夜景よ。覚えときな。"] },
    "$nb_ped4": { job: "配達員", hello: ["急いでるんで、ちょっとだけなら！", "お、配達の依頼っすか？"],
        chat: ["この街の道は碁盤の目だから、慣れれば迷わないっすよ。左側通行も忘れずに。", "路地は車じゃ通りにくいけど、走って抜けると近道になるんすよ。", "港の倉庫街は荷物の受け渡しによく使われるんす。……表に出せないやつも、ね。"] },
    "$nb_ped5": { job: "ご隠居", hello: ["おお、若いの。年寄りに何か用かね。", "ふぉっふぉっ。話し相手は大歓迎じゃよ。"],
        chat: ["昔はこの辺りも静かな漁師町じゃった。ネオンが灯ったのはここ二十年ほどじゃ。", "警察に追われたら、まず姿を隠すことじゃ。見られなければ、そのうち諦めて帰っていく。", "わしの若い頃はな、ケンカは素手と決まっておったもんじゃ。"] },
    "$nb_ped6": { job: "ミュージシャン", hello: ["ヘイ、ブラザー。今夜もいいビートだな。", "お、聴きに来てくれたのか？"],
        chat: ["この街の夜は音が違う。サイレンもクラクションも、全部グルーヴさ。", "車で流れてる曲？　あれ、街のテーマソングみたいなもんだよ。", "いつか湾岸署の前で路上ライブしてやるのが夢なんだ。……捕まるかな。"] },
    "$nb_ped7": { job: "タクシー運転手", hello: ["お客さん、乗ってく？　……え、違う？", "休憩中なんだ。手短にな。"],
        chat: ["タクシーは黄色いのが目印。……盗むなよ？　商売道具なんだから。", "塗装屋のオヤジは腕がいい。どんな車も別物に見せちまう。", "南東の港には近づかない方がいい。黒蛇会のシマだからな。"] },
    "$nb_ped8": { job: "夜勤明けの人", hello: ["……ふわぁ。なに……？", "眠いんで、短めで……"],
        chat: ["病院の受付、夜中でも開いてるから助かるよ。ケガしたら行くといい。", "夜勤明けのらーめんは、背徳の味がする……。", "この街、夜の方が人が多いんだよね……。"] }
};
const DEFAULT_TYPE = { job: "通行人", hello: ["なにか用？"], chat: ["今夜も騒がしい街ね。"] };

// ------------------------------------------------------------ helpers
NB.area = function(x, y) {
    if (y >= 52) return x < 30 ? "西の桟橋" : x < 58 ? "港の倉庫街" : "南東の倉庫（黒蛇会のアジト）";
    if (y < 26) return x < 30 ? "北西の住宅街" : x < 56 ? "ダウンタウン" : "北東のネオン街";
    return x < 30 ? "中央公園のあたり" : x < 56 ? "湾岸署のあたり" : "病院通り";
};
NB.compass = function(dx, dy) {
    const a = Math.atan2(dy, dx) * 180 / Math.PI; // 0=東 90=南
    const names = ["東", "南東", "南", "南西", "西", "北西", "北", "北東"];
    return names[(Math.round(a / 45) + 8) % 8];
};
NB.directions = function(name, x, y) {
    const p = $gamePlayer, dx = x - p.x, dy = y - p.y, dist = Math.hypot(dx, dy);
    if (dist < 3) return name + "？　すぐそこだよ。";
    const m = Math.round(dist * 5 / 10) * 10;
    return name + "なら、ここから" + NB.compass(dx, dy) + "の方、\n" + m + "メートルくらい先。" + NB.area(x, y) + "だね。";
};
NB.objTarget = function() {
    const st = NB.st();
    if (!st.inMission) {
        if (st.done || !NB.MISSIONS[st.mission]) return null;
        return { name: "BAR LUNA", x: D.L.bar[0], y: D.L.bar[1] };
    }
    const o = st.obj;
    if (!o) return null;
    if (o.type === "goto") return { name: "目的地", x: o.x, y: o.y };
    if (o.type === "kill") {
        const e = NB.world.ents.find(e2 => e2.group === o.group && !e2.downed);
        if (e) return { name: "黒蛇会のやつら", x: e.x, y: e.y };
    }
    if (o.type === "lose") return { name: "塗装屋", x: D.L.paint[0], y: D.L.paint[1] };
    return null;
};

// ------------------------------------------------------------ context lines
NB.contextLine = function(e, t) {
    const st = NB.st();
    if (st.wanted >= 3) return pick(["ひっ……！　あ、あんた、さっきから警察に追われてる人でしょ！？", "こっち来ないで！　サイレンが近づいてくるじゃない！"]);
    if (st.wanted > 0) return pick(["なんか今、パトカーがこの辺うろついてるよ。……あんた何かした？", "警察が誰か探してるみたい。物騒ねえ。"]);
    if (st.weapon !== "fist" && !st.car) return pick(["……ちょっと、その物騒なもの、しまってくれない？", "そ、その銃、本物……？　話なら聞くから撃たないで……！"]);
    if (e.talked >= 3) return pick(["また来たの？　あんたも暇ねえ。", "そんなに話しかけられると照れるなあ。"]);
    return null;
};
NB.storyGossip = function() {
    const st = NB.st();
    if (st.done) return pick(["聞いた？　黒蛇会、解散したんだって。誰かが会長をやっつけたらしいよ。", "最近は港も静かになったねえ。赤いジャケットの若いのが暴れたって噂だけど。", "BAR LUNA、最近ずいぶん繁盛してるみたい。"]);
    switch (st.mission) {
        case 1: return pick(["BAR LUNA のママが、腕のいい運び屋を探してるらしいよ。", "三年前にこの街から消えた走り屋がいたんだって。帰ってきたって噂だよ。"]);
        case 2: return pick(["港の倉庫街に、最近怪しい荷物が届くらしい。", "黒蛇会ってやつらが港をうろついてるって。近づかない方がいいよ。"]);
        case 3: return pick(["中央公園に黒蛇会が居座ってて、屋台の人たちが困ってるんだって。", "公園の屋台のおやじ、ショバ代払えなくて泣いてたよ。"]);
        case 4: return pick(["湾岸署に金髪の兄ちゃんがしょっぴかれたって。ジンとかいう。", "警察と黒蛇会がつるんでるって噂、本当なのかな……。"]);
        default: return pick(["黒蛇会の会長は蛇島って男。顔に傷があるんだって。", "南東の倉庫が黒蛇会のアジトらしい。夜はフェンスの中に見張りがいっぱいいるって。"]);
    }
};
NB.rumor = function() {
    const st = NB.st();
    const left = D.L.packages.map((p, i) => [p, i]).filter(a => !st.found.includes(a[1]));
    const r = Math.random();
    if (left.length && r < 0.4) {
        const [p] = pick(left);
        return pick(["そういえば、" + NB.area(p[0], p[1]) + "で紫に光る箱を見たよ。\n誰かの落とし物かな？", NB.area(p[0], p[1]) + "の方に、ヘンな紫の包みが落ちてたって。\n拾ったらいいことあるかもよ。"]);
    }
    if (r < 0.75) return NB.storyGossip();
    return pick(["ハートの形のピカピカ、拾うと元気になるって知ってた？", "塗装屋で車を塗り直すと、警察が別の車だと思って諦めるんだってさ。", "銃砲店のオヤジ、SMGの弾も裏で売ってるらしいよ。", "病院の前に倒れてる人、たまにいるよね……。", "パトカーは路地に入れないことが多いんだって。"]);
};

// ------------------------------------------------------------ talk flow
NB.talkQueue = [];
NB.wrap = function(text, max) {
    max = max || 26;
    const out = [];
    for (let line of text.split("\n")) {
        while (line.length > max) {
            let cut = -1;
            for (let i = max; i > max * 0.5; i--) if ("、。！？　".includes(line[i - 1])) { cut = i; break; }
            if (cut < 0) cut = max;
            out.push(line.slice(0, cut));
            line = line.slice(cut);
        }
        out.push(line);
    }
    return out.join("\n");
};
NB.say = function(name, text) {
    $gameMessage.setSpeakerName(name);
    $gameMessage.add(NB.wrap(text));
};
NB.talkFront = function() {
    const p = $gamePlayer;
    const d = p.direction();
    const x = $gameMap.roundXWithDirection(p.x, d), y = $gameMap.roundYWithDirection(p.y, d);
    const e = NB.entAt(x, y);
    if (!e || e.isCar() || e.cast || e.downed) return false;
    if (e.isHostile()) return false;
    NB.startTalk(e);
    return true;
};
NB.startTalk = function(e) {
    e.turnTowardPlayer();
    e.talked = (e.talked || 0) + 1;
    e.walk = 0;
    const st = NB.st();
    if (e.kind === "cop") {
        NB.say("警官", pick(["こんばんは。夜道は気をつけて。", "この街じゃ手配されたら、まず身を隠すのが一番だ。……って、警官の俺が言うことじゃないな。", "車の盗難が増えてる。君も気をつけたまえ。"]));
        return;
    }
    if (e.kind === "thug") {
        NB.say("チンピラ", st.done ? pick(["会長がやられちまって、俺たちもうおしまいだ……。", "……もう悪さはしねえよ。たぶん。"]) : "あぁ？　なに見てんだコラ。");
        return;
    }
    const t = TYPES[e.characterName()] || DEFAULT_TYPE;
    e.job = e.job || t.job;
    const name = "通行人（" + e.job + "）";
    if (e.flee > 0) {
        NB.say(name, pick(["ひぃっ！　来ないで！", "た、助けて……！"]));
        return;
    }
    const ctx = NB.contextLine(e, t);
    if (ctx && st.wanted >= 3) { NB.say(name, ctx); e.flee = 300; return; }
    NB.say(name, ctx || pick(t.hello));
    NB.talkMenu(e, t, name);
};
NB.talkMenu = function(e, t, name) {
    $gameMessage.setChoices(["世間話をする", "道をきく", "うわさを聞く", "じゃあね"], 0, 3);
    $gameMessage.setChoiceCallback(n => {
        NB.talkQueue.push(() => {
            if (n === 0) {
                NB.say(name, pick(t.chat));
                NB.talkMenu(e, t, name);
            } else if (n === 1) {
                NB.askWay(e, t, name);
            } else if (n === 2) {
                NB.say(name, NB.rumor());
                NB.talkMenu(e, t, name);
            } else {
                NB.say(name, pick(["じゃあね。", "またね〜。", "気をつけてな。", "おう、またな。"]));
            }
        });
    });
};
NB.askWay = function(e, t, name) {
    const tgt = NB.objTarget();
    const list = [], acts = [];
    if (tgt) { list.push(tgt.name === "目的地" ? "次の目的地" : tgt.name); acts.push(() => NB.directions(tgt.name === "目的地" ? "その場所" : tgt.name, tgt.x, tgt.y)); }
    list.push("銃砲店", "病院", "塗装屋", "やっぱりいい");
    acts.push(() => NB.directions("銃砲店", D.L.gun_door[0], D.L.gun_door[1] + 1),
        () => NB.directions("病院", D.L.hosp[0], D.L.hosp[1]),
        () => NB.directions("塗装屋", D.L.paint[0], D.L.paint[1]), null);
    NB.say(name, "どこに行きたいの？");
    $gameMessage.setChoices(list, 0, list.length - 1);
    $gameMessage.setChoiceCallback(n => {
        NB.talkQueue.push(() => {
            if (acts[n]) NB.say(name, acts[n]() + "\n地図（右上）にも印が出てるはずだよ。");
            NB.talkMenu(e, t, name);
        });
    });
};

// 占い師
NB.fortune = function() {
    const st = NB.st();
    const luck = pick(["大吉", "吉", "中吉", "小吉", "末吉", "凶"]);
    const lines = [];
    lines.push("今夜のあなたは……\\C[6]" + luck + "\\C[0]。");
    const left = D.L.packages.map((p, i) => [p, i]).filter(a => !st.found.includes(a[1]));
    if (left.length && Math.random() < 0.6) {
        const [p] = pick(left);
        lines.push("見えるわ……" + NB.area(p[0], p[1]) + "に、紫の光。\nあなたを待っている宝よ。");
    } else if (!st.done) {
        lines.push(pick(["あなたの過去に、蛇の影が見える……。\n決着の時は近いわ。", "古い友が、あなたを待っている。\n縁は切れていないわ。", "弾は多めに、心は軽く。\nそれが今夜の開運法よ。"]));
    } else {
        lines.push(pick(["嵐は去ったわ。\nしばらくは穏やかな夜が続くでしょう。", "あなたの帰る場所は、もうちゃんとある。\n……それが一番の幸運よ。"]));
    }
    if (luck === "凶") lines.push("……今夜は警官と目を合わせない方がいいわね。");
    for (const l of lines) NB.say("占い師", l);
};

// 進行度を変数1へ（イベントの出現条件に使う）
NB.syncVars = function() {
    const st = NB.st();
    const v = st.done ? 6 : st.mission;
    if ($gameVariables.value(1) !== v) $gameVariables.setValue(1, v);
};

// run queued talk steps once the previous message has closed
const _GM_update = Game_Map.prototype.update;
Game_Map.prototype.update = function(sceneActive) {
    _GM_update.call(this, sceneActive);
    if (Graphics.frameCount % 15 === 0) NB.syncVars();
    if (NB.talkQueue.length && !$gameMessage.isBusy()) NB.talkQueue.shift()();
};

// Z: events first (NB_Core), then talk to the person in front, then cars
const _GP_triggerButton = Game_Player.prototype.triggerButtonAction;
Game_Player.prototype.triggerButtonAction = function() {
    if (Input.isTriggered("ok") && !NB.st().car && !$gameMap.isEventRunning()) {
        const d = this.direction();
        const x = $gameMap.roundXWithDirection(this.x, d), y = $gameMap.roundYWithDirection(this.y, d);
        const hasEvent = $gameMap.eventsXy(x, y).some(ev => ev.isTriggerIn([0]) && ev.isNormalPriority());
        if (!hasEvent && NB.talkFront()) return true;
    }
    return _GP_triggerButton.call(this);
};
})();
