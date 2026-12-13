import { Button, Color, Font, Graphics, HorizontalTextAlignment, isValid, KeyCode, Node, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import type { Battle, Choice, Mode } from './Battle';
import { HudChoices } from './HudChoices';
import { HudElements } from './HudElements';
import { HudPanel } from './HudPanel';

/** 云阙关的触摸界面。空白区域保留给下层战场瞄准，弹窗独立拦截输入。 */
export class BattleHud {
    private readonly root = new Node('云阙关界面');
    private readonly ui: HudElements;
    private readonly field: Node;
    private readonly panel: HudPanel;
    private readonly choices: HudChoices;
    private readonly ready: Node;
    private readonly wave: BaseLabel;
    private readonly left: BaseLabel;
    private readonly kills: BaseLabel;
    private readonly combo: BaseLabel;
    private readonly coins: BaseLabel;
    private readonly hp: BaseLabel;
    private readonly maxHp: BaseLabel;
    private readonly weapon: BaseLabel;
    private readonly ammo: BaseLabel;
    private readonly clip: BaseLabel;
    private readonly realm: BaseLabel;
    private readonly experience: BaseLabel;
    private readonly swords: BaseLabel;
    private readonly seals: BaseLabel;
    private readonly waveBar: BaseSprite;
    private readonly healthBar: BaseSprite;
    private readonly chargeBar: BaseSprite;
    private readonly ammoBar: BaseSprite;
    private readonly experienceBar: BaseSprite;
    private readonly boss: Node;
    private readonly bossBar: BaseSprite;
    private readonly guard: BaseSprite;
    private readonly rain: BaseSprite;
    private readonly cooldown: BaseLabel;
    private readonly charge: BaseLabel;
    private readonly notice: BaseLabel;
    private readonly fade: UIOpacity;
    private readonly crosshair: Graphics;
    private readonly ink = new Color(26, 36, 31, 187);
    private readonly ivory = new Color(255, 250, 223);
    private readonly gold = new Color(255, 230, 133);
    private readonly red = new Color(255, 88, 54);
    private readonly jade = new Color(139, 255, 240);
    private lastKills = 0;
    private killUntil = 0;
    private previousMode: Mode | null = null;
    private previousOffer: Choice[] | null = null;

    constructor(parent: Node, private readonly battle: Battle, art: (path: string) => SpriteFrame, font: Font, sound: (id: string) => boolean) {
        this.root.active = false;
        this.root.layer = parent.layer;
        this.root.addComponent(UITransform).setContentSize(540, 960);
        parent.addChild(this.root);
        const ui = new HudElements(art, font);
        this.ui = ui;
        const field = ui.sprite(this.root, 'frame', 270, 480, 540, 960).node;
        this.field = field;
        this.waveBar = ui.bar(field, 'wave', 270, 68, 158, 4);
        this.healthBar = ui.bar(field, 'health', 172, 804, 168, 8);
        this.chargeBar = ui.bar(field, 'charge', 160, 821, 156, 4);
        this.experienceBar = ui.bar(field, 'experience', 138.5, 895, 229, 6);
        this.boss = ui.sprite(field, 'boss', 270, 150.5, 350, 63).node;
        this.bossBar = ui.bar(this.boss, 'bossHealth', 175, 48.5, 324, 7);
        this.wave = ui.readout(field, '波次', 270, 39, 119, 32, '#fff1c1');
        this.left = ui.readout(field, '剩余妖灵', 270, 93, 167, 18, '#fff5d3', 'body');
        this.left.isBold = true;
        this.kills = ui.readout(field, '斩妖', 94, 98, 56, 24, '#ffffff', 'number', HorizontalTextAlignment.LEFT);
        this.kills.isItalic = true;
        this.combo = ui.readout(field, '连斩', 158, 98, 76, 20, '#ffdf84');
        this.coins = ui.label(field, '铜钱', 452, 42, 36, 21, '#ffe29a', 'number');
        this.hp = ui.readout(field, '气血', 121, 777, 63, 30, '#ffffff', 'number');
        this.hp.isItalic = true;
        this.maxHp = ui.readout(field, '最大气血', 188, 780, 75, 18, '#efdfbb', 'number', HorizontalTextAlignment.LEFT);
        this.realm = ui.readout(field, '境界', 80, 866, 118, 29, '#ffe2a0', 'brush', HorizontalTextAlignment.LEFT);
        this.experience = ui.readout(field, '修为', 195, 866, 120, 17, '#efe4c3', 'body', HorizontalTextAlignment.RIGHT);
        this.swords = ui.readout(field, '飞剑', 101, 921, 96, 21, '#a5fff2', 'brush', HorizontalTextAlignment.LEFT);
        this.seals = ui.readout(field, '符印', 202, 921, 108, 21, '#ffdf96', 'brush', HorizontalTextAlignment.RIGHT);
        const refill = ui.button(ui.node(field, '换符', 420, 786, 204, 70));
        refill.on(Button.EventType.CLICK, this.onReload, this);
        this.weapon = ui.readout(refill, '法器', 60, 31, 80, 23, '#ffdf96');
        this.ammo = ui.readout(refill, '剩余灵符', 129, 28, 57, 33, '#ffffff', 'number');
        this.ammo.isItalic = true;
        this.clip = ui.readout(refill, '符匣', 180, 32, 48, 18, '#efdfbb', 'number', HorizontalTextAlignment.LEFT);
        this.ammoBar = ui.bar(refill, 'ammo', 103.5, 57.5, 187, 9);
        ui.button(ui.sprite(field, 'pause', 503.5, 42.5, 61, 61).node).on(Button.EventType.CLICK, this.onPause, this);
        ui.button(ui.sprite(field, 'luck', 462.5, 101, 143, 68).node).on(Button.EventType.CLICK, this.onShop, this);
        this.guard = ui.sprite(field, 'guard', 350, 882, 118, 140);
        this.rain = ui.sprite(field, 'rain', 470, 882, 118, 140);
        ui.button(this.guard.node).on(Button.EventType.CLICK, this.onGuard, this);
        ui.button(this.rain.node).on(Button.EventType.CLICK, this.onRain, this);
        this.cooldown = ui.label(this.guard.node, '冷却', 59, 60, 65, 23, '#ffffff', 'number');
        this.charge = ui.label(this.rain.node, '剑意', 59, 60, 65, 23, '#ffffff', 'number');
        this.crosshair = ui.node(field, '准星', 270, 480, 62, 62).addComponent(Graphics);
        this.notice = ui.readout(field, '战斗提示', 270, 218, 500, 32, '#ffea99');
        this.fade = this.notice.node.addComponent(UIOpacity);
        this.ready = ui.node(field, '待战', 270, 696, 360, 116);
        ui.button(ui.sprite(this.ready, 'start', 180, 46, 320, 90).node).on(Button.EventType.CLICK, this.onStart, this);
        const hint = ui.readout(this.ready, '操作提示', 180, 94, 347, 18, '#fff9e7', 'body');
        hint.isBold = true;
        hint.setText('按住拖动瞄准　·　松手自动射击');
        this.panel = new HudPanel(this.root, ui, battle, sound);
        this.choices = new HudChoices(this.root, ui, battle);
        this.update();
        this.root.active = true;
    }

    /** 同一帧可从战斗跨越到下一次突破，用选项引用区分两轮选择。 */
    update(): void {
        const battle = this.battle;
        const mode = battle.mode;
        if (mode !== this.previousMode) {
            this.previousMode = mode;
            this.field.active = mode === 'ready' || mode === 'fight';
            this.ready.active = mode === 'ready';
            this.choices.node.active = mode === 'choice';
            this.panel.node.active = mode === 'pause' || mode === 'rest' || mode === 'win' || mode === 'lose';
            if (this.panel.node.active) {
                this.panel.open();
            }
        }
        if (this.field.active) {
            this.refreshField();
        } else if (this.panel.node.active) {
            this.panel.refreshSound();
        } else if (mode === 'choice' && this.previousOffer !== battle.choices) {
            this.previousOffer = battle.choices;
            this.choices.open();
        }
    }

    /** 卸载所有界面节点及绑定到节点的点击事件。 */
    dispose(): void {
        if (isValid(this.root, true)) {
            this.root.destroy();
        }
    }

    /** 战斗和弹窗按模式独占快捷键，方向键仅用于选择菜单。 */
    keyDown(key: KeyCode): void {
        const mode = this.battle.mode;
        if (mode === 'choice') {
            this.choices.keyDown(key);
        } else if (key === KeyCode.KEY_G) {
            this.onShop();
        } else if (key === KeyCode.ESCAPE || key === KeyCode.KEY_P) {
            if (mode === 'pause') {
                this.battle.proceed();
            } else {
                this.onPause();
            }
        } else if (mode !== 'ready' && mode !== 'fight') {
            this.panel.keyDown(key);
        } else if (key === KeyCode.ENTER) {
            this.onStart();
        } else if (key === KeyCode.KEY_E || key === KeyCode.SPACE) {
            this.onGuard();
        } else if (key === KeyCode.KEY_Q) {
            this.onRain();
        } else if (key === KeyCode.KEY_R) {
            this.onReload();
        }
    }

    private onStart(): void {
        this.battle.start();
    }

    private onPause(): void {
        this.battle.pause();
    }

    private onShop(): void {
        this.battle.shop();
    }

    private onReload(): void {
        this.battle.reload();
    }

    private onGuard(): void {
        this.battle.guard();
    }

    private onRain(): void {
        this.battle.rain();
    }

    /** 仅刷新数值、冷却状态和裁切比例，不重建战斗节点。 */
    private refreshField(): void {
        const battle = this.battle;
        const player = battle.p;
        this.wave.setText(battle.waveName);
        this.waveBar.fillRange = battle.left / battle.total;
        this.left.setText('剩余妖灵   ' + battle.left);
        this.kills.setText(String(battle.kills));
        this.combo.setText(battle.combo >= 3 ? battle.combo + ' 连斩' : '');
        this.coins.setText(String(player.coins));
        this.hp.setText(String(player.hp));
        this.maxHp.setText('/ ' + player.maxHp);
        this.healthBar.fillRange = player.hp / player.maxHp;
        this.chargeBar.fillRange = player.charge / 100;
        this.weapon.setText(player.reload ? '换符中' : '苍龙印');
        this.ammo.setText(String(player.ammo));
        this.clip.setText('/ ' + player.clip);
        this.ammoBar.fillRange = player.reload || player.ammo / player.clip;
        this.realm.setText(battle.realm);
        this.experience.setText('修为 ' + player.xp + ' / ' + battle.needed);
        this.experienceBar.fillRange = player.xp / battle.needed;
        this.swords.setText('御剑 ×' + player.swords);
        this.seals.setText('符印 ×' + player.draws);
        this.ui.frame(this.guard, player.guardCD > 0 ? 'guardCool' : 'guard');
        this.ui.frame(this.rain, player.charge < 100 ? 'rainCool' : 'rain');
        this.cooldown.setText(player.guardCD > 0 ? player.guardCD.toFixed(1) : '');
        this.charge.setText(player.charge < 100 ? Math.floor(player.charge) + '%' : '');
        this.notice.setText(battle.notice);
        const reveal = Math.min(1, battle.notifyTime * 3.5, (battle.noticeLength - battle.notifyTime) * 12);
        this.fade.opacity = Math.round(255 * Math.max(0, reveal));
        let bossVisible = false;
        let hit = false;
        for (const foe of battle.foes) {
            if (foe.boss && !foe.dead) {
                bossVisible = true;
                this.bossBar.fillRange = foe.hp / foe.maxHp;
            }
            if (foe.hit > 0) {
                hit = true;
            }
        }
        this.boss.active = bossVisible;
        this.drawAim(hit);
    }

    /** 准星随灵弹发射扩张，命中变金、击杀变红，换符时外圈表示进度。 */
    private drawAim(hit: boolean): void {
        const battle = this.battle;
        const player = battle.p;
        const pen = this.crosshair;
        pen.node.active = battle.mode === 'fight';
        if (this.lastKills !== battle.kills) {
            this.lastKills = battle.kills;
            this.killUntil = battle.kills > 0 ? battle.clock + 0.2 : 0;
        }
        if (!pen.node.active) {
            return;
        }
        pen.node.setPosition(player.crossX - 270, 480 - player.crossY);
        pen.clear();
        const gap = 7 + 5 * player.fire;
        for (let pass = 0; pass < 2; pass++) {
            pen.lineWidth = pass === 0 ? 4 : 2;
            pen.strokeColor = pass === 0 ? this.ink : this.ivory;
            for (const sign of [-1, 1]) {
                pen.moveTo(sign * gap, 0);
                pen.lineTo(sign * (gap + 9), 0);
                pen.moveTo(0, sign * gap);
                pen.lineTo(0, sign * (gap + 9));
            }
            pen.stroke();
        }
        pen.fillColor = this.gold;
        pen.circle(0, 0, 2.15);
        pen.fill();
        const killed = battle.clock < this.killUntil;
        if (hit || killed) {
            pen.strokeColor = killed ? this.red : this.gold;
            pen.lineWidth = 3;
            for (const x of [-1, 1]) {
                for (const y of [-1, 1]) {
                    pen.moveTo(8 * x, 8 * y);
                    pen.lineTo(16 * x, 16 * y);
                }
            }
            pen.stroke();
        }
        if (player.reload > 0) {
            pen.strokeColor = this.jade;
            pen.lineWidth = 2;
            pen.arc(0, 0, 26, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * player.reload, false);
            pen.stroke();
        }
    }
}
