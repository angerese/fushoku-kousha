/*:
 * @target MZ
 * @plugindesc WASD移動とキーコンフィグ機能を追加するプラグイン
 * @author Ange
 *
 * @command OpenKeyConfig
 * @text Open Key Config
 * @desc Opens the key configuration screen for movement keys.
 *
 * @help
 * MoveKeyConfig.js
 * - デフォルトで W A S D を 上 左 下 右 に割り当てます。
 * - プラグインコマンド "OpenKeyConfig" で設定画面を開き、キーを押して割り当てます。
 * - 設定は localStorage に保存されます。削除したい場合はブラウザのストレージを消してください。
 */

(() => {
  const PLUGIN_NAME = "WASDKeyConfig";
  const STORAGE_KEY = "WASDKeyConfig_v1";

  // デフォルトキーコード（W A S D）
  const DEFAULT = {
    up: 87,    // W
    left: 65,  // A
    down: 83,  // S
    right: 68  // D
  };

  // 保存・読み込み
  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT);
      const parsed = JSON.parse(raw);
      return Object.assign({}, DEFAULT, parsed);
    } catch (e) {
      return Object.assign({}, DEFAULT);
    }
  }
  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (e) {
      // ignore
    }
  }

  // 現在の設定を適用（Input.keyMapper を更新）
  function applyConfig(cfg) {
    // まず既存で up/left/down/right に割り当てられているキーを削除
    for (const code in Input.keyMapper) {
      const name = Input.keyMapper[code];
      if (name === 'up' || name === 'left' || name === 'down' || name === 'right') {
        delete Input.keyMapper[code];
      }
    }
    // 新しい割り当てを追加
    Input.keyMapper[cfg.up] = 'up';
    Input.keyMapper[cfg.left] = 'left';
    Input.keyMapper[cfg.down] = 'down';
    Input.keyMapper[cfg.right] = 'right';
  }

  // 起動時に設定を読み込んで適用
  const _loadedConfig = loadConfig();
  applyConfig(_loadedConfig);

  // プラグインコマンドで設定画面を開く
  PluginManager.registerCommand(PLUGIN_NAME, "OpenKeyConfig", args => {
    SceneManager.push(Scene_KeyConfig);
  });

  // シンプルなキーコンフィグ用シーン
  function Scene_KeyConfig() {
    this.initialize.apply(this, arguments);
  }
  Scene_KeyConfig.prototype = Object.create(Scene_MenuBase.prototype);
  Scene_KeyConfig.prototype.constructor = Scene_KeyConfig;

  Scene_KeyConfig.prototype.initialize = function() {
    Scene_MenuBase.prototype.initialize.call(this);
    this._config = loadConfig();
    this._order = ['up', 'left', 'down', 'right'];
    this._index = 0;
    this._waitingForKey = false;
  };

  Scene_KeyConfig.prototype.create = function() {
    Scene_MenuBase.prototype.create.call(this);
    this.createHelpWindow();
    this.createStatusWindow();
    this.refreshStatus();
  };

  Scene_KeyConfig.prototype.createHelpWindow = function() {
    this._helpWindow = new Window_Help(1);
    this._helpWindow.setText("割り当てたいキーを押してください。キャンセルで終了。");
    this.addWindow(this._helpWindow);
  };

  Scene_KeyConfig.prototype.createStatusWindow = function() {
    const ww = Graphics.boxWidth;
    const wh = Graphics.boxHeight - this._helpWindow.height;
    this._statusWindow = new Window_Base(0, this._helpWindow.height, ww, wh);
    this.addWindow(this._statusWindow);
  };

  Scene_KeyConfig.prototype.refreshStatus = function() {
    const win = this._statusWindow;
    win.contents.clear();
    win.drawText("キーコンフィグ（移動）", 0, 0, win.contentsWidth(), 'center');
    const startY = 48;
    const lineHeight = win.lineHeight();
    for (let i = 0; i < this._order.length; i++) {
      const keyName = this._order[i];
      const code = this._config[keyName];
      const label = keyName === 'up' ? '上' : keyName === 'down' ? '下' : keyName === 'left' ? '左' : '右';
      const text = `${label}: ${codeToName(code)}`;
      const x = 24;
      const y = startY + i * lineHeight;
      win.drawText(text, x, y, win.contentsWidth() - 48, 'left');
      if (i === this._index) {
        // 選択中マーク
        win.drawText("←", win.contentsWidth() - 32, y, 32, 'right');
      }
    }
    win.drawText("決定: キーを押す  キャンセル: 終了", 0, win.contentsHeight() - lineHeight, win.contentsWidth(), 'center');
  };

  // キーコードを見やすい名前に変換（簡易）
  function codeToName(code) {
    if (!code && code !== 0) return "未設定";
    // 英字
    if (code >= 65 && code <= 90) return String.fromCharCode(code);
    // 矢印キー
    if (code === 37) return "Left";
    if (code === 38) return "Up";
    if (code === 39) return "Right";
    if (code === 40) return "Down";
    // スペース等
    if (code === 32) return "Space";
    return "Key" + code;
  }

  // キー入力待ちの処理：Scene の update で監視
  Scene_KeyConfig.prototype.update = function() {
    Scene_MenuBase.prototype.update.call(this);
    if (this._waitingForKey) {
      // ここでは Input._latestButton or Input._currentState を直接参照せず、キーコードを拾うためにイベントを使う
      // 代わりに一時的に document の keydown を使う
      return;
    }
    // 決定（Enter/Space/クリック）で割り当て待ちに入る
    if (Input.isTriggered('ok')) {
      this.startWaitingForKey();
    } else if (Input.isTriggered('cancel')) {
      this.popScene();
    } else if (Input.isTriggered('down')) {
      this._index = (this._index + 1) % this._order.length;
      this.refreshStatus();
    } else if (Input.isTriggered('up')) {
      this._index = (this._index + this._order.length - 1) % this._order.length;
      this.refreshStatus();
    }
  };

  Scene_KeyConfig.prototype.startWaitingForKey = function() {
    this._waitingForKey = true;
    this._helpWindow.setText("割り当てるキーを押してください（Escでキャンセル）");
    // 一時的に keydown リスナを追加
    this._keyHandler = (e) => {
      e.preventDefault();
      const code = e.keyCode || e.which;
      if (code === 27) { // Esc キャンセル
        this._waitingForKey = false;
        this._helpWindow.setText("割り当てをキャンセルしました。");
        this.refreshStatus();
        document.removeEventListener('keydown', this._keyHandler);
        return;
      }
      // 重複チェック：同じキーが他の方向に割り当てられていたら上書き
      const target = this._order[this._index];
      // remove any existing mapping in config that equals this code
      for (const k of this._order) {
        if (this._config[k] === code) {
          this._config[k] = null;
        }
      }
      this._config[target] = code;
      saveConfig(this._config);
      applyConfig(this._config);
      this._waitingForKey = false;
      this._helpWindow.setText("保存しました。");
      this.refreshStatus();
      document.removeEventListener('keydown', this._keyHandler);
    };
    document.addEventListener('keydown', this._keyHandler);
  };

  // シーン終了時にリスナが残らないように
  const _Scene_KeyConfig_terminate = Scene_KeyConfig.prototype.terminate;
  Scene_KeyConfig.prototype.terminate = function() {
    if (this._keyHandler) {
      document.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
    _Scene_KeyConfig_terminate && _Scene_KeyConfig_terminate.call(this);
  };

  // 追加: メニューや任意の場所から開きやすくするため、ショートカットキー（F1）で開く（任意）
  // ※不要ならこのブロックを削除してください
  const _Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function() {
    _Scene_Map_update.call(this);
    if (Input.isTriggered('f1')) {
      SceneManager.push(Scene_KeyConfig);
    }
  };

})();