import { Button, KeyCode, Node } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import type { Battle } from './Battle';
import { HudElements } from './HudElements';

/** 只负责战中暂停。通关、失败和关卡进度由主场景统一处理。 */
export class HudPanel {
    readonly node: Node;
    private readonly wave: BaseLabel;
    private readonly wall: BaseLabel;
    private readonly loadout: BaseLabel;
    private readonly weapon: BaseLabel;
    private readonly slots: BaseLabel[] = [];
    private readonly action: BaseLabel;
    private readonly extra: BaseLabel;
    private readonly audio: BaseLabel;
    private readonly message: BaseLabel;
    private confirming = false;

    constructor(parent: Node, ui: HudElements, private readonly battle: Battle, private readonly sound: (id: string) => boolean, private readonly giveUp: () => void) {
        this.node = ui.modal(parent, '暂歇片刻');
        this.wave = ui.label(this.node, '关卡', 270, 157, 442, 27, '#ffd791');
        ui.sprite(this.node, 'card-sword', 270, 295, 462, 181);
        this.wall = ui.label(this.node, '城墙', 270, 246, 394, 21, '#fff0c6', 'body');
        this.weapon = ui.label(this.node, '主武器', 270, 295, 411, 28, '#fff4d3');
        this.loadout = ui.label(this.node, '武器状态', 270, 338, 402, 19, '#a0f2de', 'body');
        ui.label(this.node, '技能栏', 270, 428, 365, 28, '#ffdc96').setText('战斗技能');
        for (let i = 0; i < 6; i++) {
            const y = 477 + Math.floor(i / 2) * 42;
            this.slots.push(ui.label(this.node, '技能' + i, 165 + 210 * (i % 2), y, 205, 19, '#c7f6e6', 'body'));
        }
        this.message = ui.label(this.node, '说明', 270, 634, 470, 18, '#ffe9aa', 'body');
        const leave = ui.sprite(this.node, 'secondary', 161, 711, 213, 83).node;
        const resume = ui.sprite(this.node, 'primary', 379, 711, 213, 83).node;
        ui.button(leave).on(Button.EventType.CLICK, this.onLeave, this);
        ui.button(resume).on(Button.EventType.CLICK, this.onResume, this);
        this.extra = ui.label(leave, '离开', 106.5, 39, 173, 25, '#fff3c7');
        this.action = ui.label(resume, '继续', 106.5, 39, 173, 25, '#402717');
        const audio = ui.sprite(this.node, 'audio', 270, 798, 138, 50).node;
        ui.button(audio).on(Button.EventType.CLICK, this.onSound, this);
        this.audio = ui.label(audio, '声音', 84, 23, 78, 19, '#efe5c4', 'body');
        ui.label(this.node, '快捷键', 270, 877, 445, 16, '#a6cfc7', 'body').setText('A 切换瞄准　·　P 暂停　·　M 静音');
    }

    /** 停表后读取快照，暂停期间声音仍可切换。 */
    open(): void {
        const battle = this.battle;
        this.wave.setText(battle.waveName + '　·　Lv.' + battle.p.level);
        this.wall.setText('城墙 ' + battle.p.hp + ' / ' + battle.p.maxHp + '　·　斩妖 ' + battle.kills);
        this.weapon.setText(battle.weaponName + '  Lv.' + battle.weaponLevel + '　× ' + battle.guns.length);
        const ammo = battle.guns.map(gun =>
            gun.ammo + '/' + gun.clip
        );
        this.loadout.setText('弹量　' + ammo.join('　'));
        for (let i = 0; i < this.slots.length; i++) {
            const skill = battle.skills[i];
            this.slots[i].setText(skill ? skill.name + '  Lv.' + skill.level : '—');
        }
        this.confirm(false);
        this.refreshSound();
    }

    /** 声音也可以由外部按键切换。 */
    refreshSound(): void {
        this.audio.setText(this.sound('isMuted') ? '声音关' : '声音开');
    }

    /** 放弃需要在原按钮再次确认，避免误触清除本局成长。 */
    private confirm(value: boolean): void {
        this.confirming = value;
        this.extra.setText(value ? '确认放弃' : '放弃战斗');
        this.action.setText(value ? '取消' : '继续战斗');
        this.message.setText(value ? '将返回推币机，本局技能与枪数会清空' : '拖动轮盘转为手动，轻点妖灵或红框可集火');
    }

    private onResume(): void {
        this.sound('click');
        if (this.confirming) {
            this.confirm(false);
        } else {
            this.battle.proceed();
        }
    }

    private onLeave(): void {
        this.sound('click');
        if (this.confirming) {
            this.giveUp();
        } else {
            this.confirm(true);
        }
    }

    private onSound(): void {
        this.sound('mute');
        this.refreshSound();
    }

    /** 确认放弃时用退出键可返回正常暂停菜单。 */
    keyDown(key: KeyCode): void {
        if (key === KeyCode.ESCAPE || key === KeyCode.KEY_P || key === KeyCode.ENTER) {
            this.onResume();
        }
    }
}
