import { Button, Color, HorizontalTextAlignment, KeyCode, Node, Tween, tween, Vec3 } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import type { Battle, Choice } from './Battle';
import type { School } from './Rules';
import { HudElements } from './HudElements';

const accents: Record<School, string> = { fire: '#ffbc79', sword: '#71ffe6', spell: '#d3bdff', life: '#fff08e' };

/** 战斗技能和主武器使用相同版式，结果卡没有点击事件。 */
class ChoiceCard {
    readonly node: Node;
    private readonly card: BaseSprite;
    private readonly motif: BaseSprite;
    private readonly name: BaseLabel;
    private readonly badge: BaseLabel;
    private readonly stat: BaseLabel;
    private readonly info: BaseLabel;
    private offer: Choice | null = null;
    private pressed: Choice | null = null;

    constructor(parent: Node, private readonly ui: HudElements, private readonly battle: Battle, private readonly index: number, compact: boolean) {
        const height = compact ? 111 : 174;
        this.card = ui.sprite(parent, 'card-fire', 270, 480, 480, height);
        this.node = this.card.node;
        if (!compact) {
            this.node.on(Node.EventType.TOUCH_START, this.onPress, this);
            ui.button(this.node).on(Button.EventType.CLICK, this.onChoose, this);
        }
        const icon = compact ? 89 : 131;
        const start = compact ? 106 : 142;
        const left = HorizontalTextAlignment.LEFT;
        this.motif = ui.sprite(this.node, 'motif-power', start / 2 + 4, height / 2, icon, icon);
        ui.label(this.node, '序号', 441, compact ? 14 : 22, 27, compact ? 16 : 21, '#25191a', 'number').setText(String(index + 1));
        this.name = ui.label(this.node, '功法', start + 95, height * 0.27, 190, compact ? 26 : 32, '#fff4d3', 'brush', left);
        this.badge = ui.label(this.node, '类别', 375, height * 0.27, 93, compact ? 17 : 20, '#ffdf96');
        this.stat = ui.label(this.node, '数值', start + 146, height * 0.53, 292, compact ? 18 : 21, '#fff2d9', 'body', left);
        this.stat.isBold = true;
        this.info = ui.label(this.node, '说明', start + 150, height * 0.76, 300, compact ? 16 : 18, '#ebdfcd', 'body', left);
    }

    private onPress(): void {
        this.pressed = this.offer;
    }

    /** 连续升级时，上一轮未结束的触摸不能点中新一轮。 */
    private onChoose(): void {
        if (this.pressed && this.pressed === this.battle.choices[this.index]) {
            this.pressed = null;
            this.battle.choose(this.index);
        }
    }

    /** 卡位不足时收起空卡，其余项垂直居中，数字直接来自结算快照。 */
    show(choice: Choice | undefined, y: number): void {
        Tween.stopAllByTarget(this.node);
        this.pressed = null;
        this.node.active = !!choice;
        if (!choice) {
            this.offer = null;
            return;
        }
        this.offer = choice;
        this.node.setPosition(0, 462 - y);
        this.node.setScale(1, 1, 1);
        tween(this.node).delay(this.index * 0.04).to(0.22, { position: new Vec3(0, 480 - y, 0) }, { easing: 'quadOut' }).start();
        this.ui.frame(this.card, 'card-' + choice.school);
        this.ui.frame(this.motif, 'motif-' + choice.icon);
        this.name.setText(choice.name);
        let type = choice.rank === 0 ? '新技能' : '技能升级';
        if (choice.kind === 'guns') {
            type = '增枪';
        } else if (choice.kind === 'weapon') {
            type = '主武器';
        } else if (choice.awakened) {
            type = '觉醒';
        }
        this.badge.setText(type);
        this.stat.setText(choice.label + '   ' + choice.before + '  →  ' + choice.after);
        this.stat.color = new Color().fromHEX(accents[choice.school]);
        this.info.setText(choice.info);
        this.focus(false);
    }

    /** 方向键选定时弱化其余选项。 */
    focus(dim: boolean): void {
        this.card.color = dim ? new Color(125, 141, 146) : new Color(255, 255, 255);
    }
}

/** 升级需要选择；宝箱只展示已经发放的结果，两种弹窗分别拦截输入。 */
export class HudChoices {
    readonly node: Node;
    readonly chest: Node;
    private readonly level: BaseLabel;
    private readonly tip: BaseLabel;
    private readonly summary: BaseLabel;
    private readonly cards: ChoiceCard[] = [];
    private readonly loot: ChoiceCard[] = [];
    private selection = -1;
    private lastOffer: Choice[] | null = null;
    private lastChest: Choice[] | null = null;

    constructor(parent: Node, ui: HudElements, private readonly battle: Battle) {
        this.node = ui.modal(parent, '境界突破');
        this.level = ui.label(this.node, '等级', 270, 156, 450, 24, '#fff5d8', 'body');
        this.tip = ui.label(this.node, '选择提示', 270, 846, 440, 28, '#ffe5aa');
        ui.label(this.node, '操作提示', 270, 885, 426, 17, '#d8ece1', 'body').setText('点击卡牌领悟　·　键盘按对应数字');
        for (let i = 0; i < 3; i++) {
            this.cards.push(new ChoiceCard(this.node, ui, battle, i, false));
        }
        this.chest = ui.modal(parent, '技能宝箱');
        this.summary = ui.label(this.chest, '获得', 270, 154, 450, 20, '#ffefc8', 'body');
        for (let i = 0; i < 5; i++) {
            this.loot.push(new ChoiceCard(this.chest, ui, battle, i, true));
        }
        const confirm = ui.sprite(this.chest, 'primary', 270, 863, 238, 83).node;
        ui.button(confirm).on(Button.EventType.CLICK, this.onAccept, this);
        ui.label(confirm, '关闭结果', 119, 39, 155, 30, '#43220e').setText('继 续');
    }

    /** 同一击杀可连升多级并触发多个宝箱，逐轮检查结果数组身份。 */
    update(): void {
        const battle = this.battle;
        this.node.active = battle.mode === 'choice';
        this.chest.active = battle.mode === 'chest';
        if (this.node.active && this.lastOffer !== battle.choices) {
            this.lastOffer = battle.choices;
            this.selection = -1;
            const count = battle.choices.length;
            this.level.setText('Lv.' + battle.p.level + '　·　战斗技能 ' + battle.skills.length + ' / 6');
            this.tip.setText(count === 3 ? '三选一 · 领悟功法' : '选择一项强化');
            for (let i = 0; i < this.cards.length; i++) {
                this.cards[i].show(battle.choices[i], 500 + (i - (count - 1) / 2) * 193);
            }
        }
        if (this.chest.active && this.lastChest !== battle.chest) {
            this.lastChest = battle.chest;
            const count = battle.chest.length;
            this.summary.setText('已获得 ' + count + ' 张技能卡　·　效果已生效');
            for (let i = 0; i < this.loot.length; i++) {
                this.loot[i].show(battle.chest[i], 495 + (i - (count - 1) / 2) * 123);
            }
        }
    }

    private onAccept(): void {
        if (this.lastChest === this.battle.chest) {
            this.battle.acceptChest();
        }
    }

    /** 方向键在真实卡数内循环，回车只确认当前选项。 */
    keyDown(key: KeyCode): void {
        if (this.battle.mode === 'chest') {
            if (key === KeyCode.ENTER || key === KeyCode.SPACE) {
                this.onAccept();
            }
            return;
        }
        const count = this.battle.choices.length;
        if (!count || this.lastOffer !== this.battle.choices) {
            return;
        }
        if (key >= KeyCode.DIGIT_1 && key < KeyCode.DIGIT_1 + count) {
            this.battle.choose(key - KeyCode.DIGIT_1);
        } else if (key >= KeyCode.NUM_1 && key < KeyCode.NUM_1 + count) {
            this.battle.choose(key - KeyCode.NUM_1);
        } else if (key === KeyCode.ENTER && this.selection >= 0) {
            this.battle.choose(this.selection);
        } else if (key === KeyCode.ARROW_UP || key === KeyCode.ARROW_LEFT) {
            this.select(this.selection < 0 ? count - 1 : (this.selection + count - 1) % count);
        } else if (key === KeyCode.ARROW_DOWN || key === KeyCode.ARROW_RIGHT) {
            this.select((this.selection + 1) % count);
        }
    }

    private select(index: number): void {
        this.selection = index;
        for (let i = 0; i < this.cards.length; i++) {
            this.cards[i].focus(i !== index);
        }
    }
}
