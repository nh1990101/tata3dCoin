import { BlockInputEvents, Button, Color, HorizontalTextAlignment, KeyCode, Node, Tween, tween, Vec3 } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import { Battle, Choice, School } from './Battle';
import { HudElements } from './HudElements';

const accents: Record<School, string> = { fire: '#ffad58', sword: '#71ffe6', spell: '#bfacff', life: '#fff08e' };

/** 卡面和功法图案独立复用，所有升级数字直接来自战斗结算选项。 */
class ChoiceCard {
    private readonly card: BaseSprite;
    private readonly motif: BaseSprite;
    private readonly name: BaseLabel;
    private readonly rank: BaseLabel;
    private readonly badge: Node;
    private readonly stat: BaseLabel;
    private readonly before: BaseLabel;
    private readonly after: BaseLabel;
    private readonly info: BaseLabel;
    private readonly position: Vec3;

    constructor(parent: Node, private readonly ui: HudElements, private readonly battle: Battle, private readonly index: number) {
        this.card = ui.sprite(parent, 'card-fire', 270, 314.5 + 193 * index, 480, 177);
        const node = ui.button(this.card.node);
        node.on(Button.EventType.CLICK, this.onChoose, this);
        this.position = node.position.clone();
        this.motif = ui.sprite(node, 'motif-power', 77.5, 88.5, 141, 141);
        ui.label(node, '序号', 441.5, 23, 28, 22, '#25191a', 'number').setText(String(index + 1));
        this.name = ui.label(node, '功法', 228, 52, 148, 36, '#fff4d3');
        this.badge = ui.sprite(node, 'badge', 346, 52, 73, 34).node;
        this.rank = ui.label(node, '重数', 362, 52, 108, 19, '#ffdf96');
        this.stat = ui.label(node, '属性', 200, 97, 90, 21, '#fff2d9', 'body');
        this.before = ui.label(node, '原值', 284, 97, 70, 21, '#e2d9c8', 'number');
        ui.label(node, '变化', 336, 97, 30, 23, '#fff2d9', 'body').setText('→');
        this.after = ui.label(node, '新值', 402, 97, 94, 25, '#ffffff', 'number', HorizontalTextAlignment.LEFT);
        this.info = ui.label(node, '说明', 306, 134, 300, 18, '#ebdfcd', 'body', HorizontalTextAlignment.LEFT);
    }

    /** 一次突破仅响应一次，战斗层负责校验后扣除修为。 */
    private onChoose(): void {
        this.battle.choose(this.index);
    }

    /** 连续突破时取消上一轮入场位移。 */
    show(choice: Choice): void {
        const node = this.card.node;
        Tween.stopAllByTarget(node);
        node.setPosition(0, this.position.y - 18);
        node.setScale(1, 1, 1);
        tween(node).delay(this.index * 0.055).to(0.3, { position: this.position }, { easing: 'quadOut' }).start();
        this.ui.frame(this.card, 'card-' + choice.school);
        this.ui.frame(this.motif, 'motif-' + choice.key);
        this.name.setText(choice.name);
        this.rank.node.active = choice.rank > 0;
        this.badge.active = choice.rank === 0;
        this.rank.setText(this.rankName(choice.rank) + '重 → ' + this.rankName(choice.rank + 1) + '重');
        this.stat.setText(choice.label);
        this.before.setText(choice.before);
        this.after.setText(choice.after);
        this.after.color = new Color().fromHEX(accents[choice.school]);
        this.info.setText(choice.info);
        this.focus(false);
    }

    private rankName(rank: number): string {
        return rank < 10 ? '零一二三四五六七八九'.charAt(rank) : String(rank);
    }

    /** 键盘切换时弱化其余选项，触摸时保留全部亮度。 */
    focus(dim: boolean): void {
        this.card.color = dim ? new Color(125, 141, 146) : new Color(255, 255, 255);
    }
}

/** 突破弹层单独拦截触摸，避免选卡同时触发瞄准。 */
export class HudChoices {
    readonly node: Node;
    private readonly realm: BaseLabel;
    private readonly cards: ChoiceCard[] = [];
    private selection = -1;

    constructor(parent: Node, ui: HudElements, private readonly battle: Battle) {
        this.node = ui.sprite(parent, 'choice', 270, 480, 540, 960).node;
        this.node.addComponent(BlockInputEvents);
        this.realm = ui.label(this.node, '新境界', 270, 173, 116, 32, '#fff5d8');
        for (let i = 0; i < 3; i++) {
            this.cards.push(new ChoiceCard(this.node, ui, battle, i));
        }
    }

    /** 三张牌在进入突破时一次刷新，等待选择期间不重复抽取。 */
    open(): void {
        this.selection = -1;
        this.realm.setText(this.battle.nextRealm);
        for (let i = 0; i < this.cards.length; i++) {
            this.cards[i].show(this.battle.choices[i]);
        }
    }

    /** 支持主键盘、小键盘及方向键确认。 */
    keyDown(key: KeyCode): void {
        if (key >= KeyCode.DIGIT_1 && key <= KeyCode.DIGIT_3) {
            this.battle.choose(key - KeyCode.DIGIT_1);
        } else if (key >= KeyCode.NUM_1 && key <= KeyCode.NUM_3) {
            this.battle.choose(key - KeyCode.NUM_1);
        } else if (key === KeyCode.ENTER && this.selection >= 0) {
            this.battle.choose(this.selection);
        } else if (key === KeyCode.ARROW_UP || key === KeyCode.ARROW_LEFT) {
            this.select(this.selection < 0 ? 2 : (this.selection + 2) % 3);
        } else if (key === KeyCode.ARROW_DOWN || key === KeyCode.ARROW_RIGHT) {
            this.select((this.selection + 1) % 3);
        }
    }

    private select(index: number): void {
        this.selection = index;
        for (let i = 0; i < this.cards.length; i++) {
            this.cards[i].focus(i !== index);
        }
    }
}
