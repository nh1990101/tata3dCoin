import { BlockInputEvents, Button, Color, KeyCode, Node } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import { Battle } from './Battle';
import { HudElements } from './HudElements';
import { Rules } from './Rules';

/** 暂停、波间和结算共用同一张卷轴，进入时根据当前战局更新按钮和统计。 */
export class HudPanel {
    readonly node: Node;
    private readonly region: BaseLabel;
    private readonly title: BaseLabel;
    private readonly report: BaseLabel;
    private readonly stats: BaseLabel[] = [];
    private readonly primary: BaseSprite;
    private readonly secondary: BaseSprite;
    private readonly action: BaseLabel;
    private readonly extra: BaseLabel;
    private readonly audio: BaseLabel;
    private selectedLeft = false;

    constructor(parent: Node, ui: HudElements, private readonly battle: Battle, private readonly sound: (id: string) => boolean) {
        this.node = ui.sprite(parent, 'panel', 270, 480, 540, 960).node;
        this.node.addComponent(BlockInputEvents);
        this.region = ui.label(this.node, '关卡', 270, 165, 241, 26, '#ffd791');
        this.title = ui.label(this.node, '标题', 270, 226, 405, 59, '#fff1c3');
        this.report = ui.label(this.node, '战况', 270, 288, 416, 18, '#e3d7b7', 'body');
        for (let i = 0; i < 6; i++) {
            this.stats.push(ui.label(this.node, '战绩' + i, 270, 404, 418, 18, '#9ee5d2', 'body'));
        }
        this.secondary = ui.sprite(this.node, 'secondary', 163.5, 555, 209, 78);
        this.primary = ui.sprite(this.node, 'primary', 376.5, 555, 209, 78);
        ui.button(this.secondary.node).on(Button.EventType.CLICK, this.onSecondary, this);
        ui.button(this.primary.node).on(Button.EventType.CLICK, this.onPrimary, this);
        this.extra = ui.label(this.secondary.node, '次操作', 104.5, 37, 164, 26, '#fff3c7');
        this.action = ui.label(this.primary.node, '主操作', 104.5, 37, 164, 26, '#402717');
        const audio = ui.sprite(this.node, 'audio', 270, 808, 138, 50).node;
        ui.button(audio).on(Button.EventType.CLICK, this.onSound, this);
        this.audio = ui.label(audio, '声音', 84, 23, 78, 19, '#efe5c4', 'body');
    }

    /** 聚宝阁返回暂停界面后也走这里，及时反映已落袋的铜钱和法宝。 */
    open(): void {
        const battle = this.battle;
        const mode = battle.mode;
        this.region.setText('云 阙 关  ·  ' + battle.waveName);
        this.secondary.node.active = mode !== 'lose';
        this.primary.node.setPosition(mode === 'lose' ? 0 : 106.5, -75);
        this.extra.setText(mode === 'win' ? '无尽试炼' : '推币祈福');
        this.report.setText('斩妖 ' + battle.kills + '　·　最高连斩 ' + battle.bestCombo + '　·　用时 ' + Math.floor(battle.seconds) + ' 秒');
        switch (mode) {
            case 'pause':
                this.title.setText('暂歇片刻');
                this.action.setText(battle.beforePause === 'ready' ? '返回山门' : '继续战斗');
                break;
            case 'rest':
                this.title.setText('妖潮已退');
                this.report.setText('斩妖 ' + battle.kills + '　·　铜钱 +2　·　至多回复 24 气血');
                this.action.setText('迎战下一波');
                break;
            case 'win':
                this.title.setText('万妖伏诛');
                this.action.setText('再来一局');
                break;
            case 'lose':
                this.title.setText('道心未灭');
                this.action.setText('再来一局');
                break;
        }
        this.select(false);
        this.showStats();
    }

    /** 声音也能由键盘切换。 */
    refreshSound(): void {
        this.audio.setText(this.sound('isMuted') ? '声音关' : '声音开');
    }

    /** 方向键在两个操作间切换。 */
    keyDown(key: KeyCode): void {
        if (key === KeyCode.ARROW_LEFT || key === KeyCode.ARROW_RIGHT) {
            this.select(this.secondary.node.active && key === KeyCode.ARROW_LEFT);
        } else if (key === KeyCode.ENTER) {
            if (this.selectedLeft) {
                this.onSecondary();
            } else {
                this.onPrimary();
            }
        }
    }

    private select(left: boolean): void {
        this.selectedLeft = left;
        this.primary.color = left ? new Color(142, 142, 142) : new Color(255, 255, 255);
        this.secondary.color = new Color(255, 255, 255);
    }

    private onPrimary(): void {
        this.sound('click');
        if (this.battle.mode === 'win') {
            this.battle.reset();
        }
        this.battle.proceed();
    }

    private onSecondary(): void {
        if (this.battle.mode === 'win') {
            this.battle.proceed();
        } else {
            this.battle.shop();
        }
    }

    private onSound(): void {
        this.sound('mute');
        this.refreshSound();
    }

    /** 基础能力、特殊属性、法宝按行展示，长局中最多六行。 */
    private showStats(): void {
        const battle = this.battle;
        const player = battle.p;
        const lines: string[] = [];
        if (battle.mode === 'win') {
            lines.push('最快通关 ' + Math.floor(battle.bestTime) + ' 秒', '可携本局符印和铜钱进入无尽试炼');
        } else if (battle.mode === 'lose') {
            lines.push('最佳斩妖 ' + battle.record, '试试用铜钱在聚宝阁强化法器');
        } else {
            lines.push(battle.realm + '　飞剑 ×' + player.swords + '　符印 ×' + player.draws + '　法宝 ×' + player.items);
            lines.push('灵力 ' + Math.round(player.power * 100) + '%　射速 ' + Math.round(player.rate * 100) + '%　暴击 ' + Math.round(player.crit * 100) + '%');
            const extras: string[] = [];
            if (player.chain) {
                extras.push('连锁雷电 ×' + player.chain);
            }
            if (player.blast) {
                extras.push('爆破 ' + Math.round(player.blast * 100) + '%');
            }
            if (player.split) {
                extras.push('追踪分弹 ×' + player.split);
            }
            if (player.leech) {
                extras.push('斩妖回血 +' + player.leech);
            }
            if (player.pierce) {
                extras.push('贯穿 ×' + player.pierce);
            }
            for (let i = 0; i < extras.length; i += 3) {
                lines.push(extras.slice(i, i + 3).join('　'));
            }
            const items: string[] = [];
            for (const key of Object.keys(player.treasures)) {
                items.push(Rules.treasure(player, key).name + ' ×' + player.treasures[key]);
            }
            if (items.length) {
                lines.push(items.join('　'));
            }
            lines.push('持有铜钱 ' + player.coins + ' 枚');
        }
        const spacing = Math.min(36, 168 / lines.length);
        for (let i = 0; i < this.stats.length; i++) {
            const row = this.stats[i];
            row.node.active = i < lines.length;
            if (row.node.active) {
                row.setText(lines[i]);
                row.node.setPosition(0, 76 + ((lines.length - 1) / 2 - i) * spacing);
            }
        }
    }
}
