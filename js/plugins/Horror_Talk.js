/*:
 * @target MZ
 * @plugindesc [腐蝕校舎] メニューに「話す」を追加し、仲間との会話イベントを呼び出します。
 * @author Claude
 *
 * @param commandName
 * @text コマンド名
 * @default 話す
 *
 * @param actorId
 * @text 話し相手のアクターID
 * @desc このアクターがパーティにいるときだけコマンドを表示します。
 * @type actor
 * @default 2
 *
 * @param commonEventId
 * @text 会話コモンイベント
 * @type common_event
 * @default 5
 *
 * @param mapVariable
 * @text マップID用変数
 * @desc 会話前に、今いるマップのIDをこの変数に入れます(部屋ごとの会話の分岐用)。
 * @type variable
 * @default 2
 *
 * @help
 * メニューの先頭に「話す」を追加します。選ぶとメニューを閉じて、
 * 指定したコモンイベントを実行します。コモンイベント側では
 * 「マップID用変数」の値で部屋ごとに会話を分岐してください。
 */
(() => {
    const P = PluginManager.parameters("Horror_Talk");
    const NAME = P.commandName || "話す";
    const ACTOR = Number(P.actorId || 2);
    const CE = Number(P.commonEventId || 5);
    const VAR = Number(P.mapVariable || 2);

    const canTalk = () => $gameParty.members().some(a => a.actorId() === ACTOR);

    const _makeCommandList = Window_MenuCommand.prototype.makeCommandList;
    Window_MenuCommand.prototype.makeCommandList = function() {
        if (canTalk()) this.addCommand(NAME, "horrorTalk", true);
        _makeCommandList.call(this);
    };

    const _createCommandWindow = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function() {
        _createCommandWindow.call(this);
        this._commandWindow.setHandler("horrorTalk", () => {
            $gameVariables.setValue(VAR, $gameMap.mapId());
            $gameTemp.reserveCommonEvent(CE);
            this.popScene();
        });
    };
})();
