import { Button, Color, Font, Graphics, isValid, KeyCode, Node, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import type { Battle } from './Battle';
import { HudChoices } from './HudChoices';
import { HudElements } from './HudElements';
import { HudPanel } from './HudPanel';
import { Rules } from './Rules';
import type { SkillState } from './Rules';

/** 六个技能按获取顺序填充。技能图与等级固定，只更新冷却扇形。 */
class SkillSlot {
    private readonly motif: BaseSprite;
    private readonly label: BaseLabel;
    private readonly cool: Graphics;
    private lastStep = -1;
    private icon = '';

    constructor(parent: Node, private readonly ui: HudElements, index: number) {
        const node = ui.node(parent, '技能槽' + index, 39, 242 + index * 68, 62, 62);
        const rim = node.addComponent(Graphics);
        rim.fillColor = new Color(4, 22, 28, 175);
        rim.circle(0, 0, 27);
        rim.fill();
        rim.strokeColor = new Color(249, 215, 154, 210);
        rim.lineWidth = 1.5;
        rim.circle(0, 0, 27);
        rim.stroke();
        rim.strokeColor = new Color(250, 213, 144, 134);
        rim.lineWidth = 1;
        rim.circle(0, 0, 23);
        rim.moveTo(0, 6);
        rim.lineTo(4, 0);
        rim.lineTo(0, -6);
        rim.lineTo(-4, 0);
        rim.close();
        rim.stroke();
        this.motif = ui.sprite(node, 'motif-swords', 31, 31, 56, 56);
        this.cool = ui.node(node, '冷却', 31, 31, 52, 52).addComponent(Graphics);
        this.cool.fillColor = new Color(2, 11, 17, 168);
        this.label = ui.readout(node, '技能等级', 48, 51, 47, 14, '#fff1c1', 'body');
        this.label.isBold = true;
    }

    /** 避免每帧对全部技能重新创建圆弧。 */
    update(skill: SkillState | undefined): void {
        this.motif.node.active = !!skill;
        this.label.node.active = !!skill;
        this.cool.node.active = !!skill;
        if (!skill) {
            return;
        }
        if (this.icon !== skill.icon) {
            this.icon = skill.icon;
            this.ui.frame(this.motif, 'motif-' + this.icon);
        }
        this.label.setText('Lv.' + skill.level);
        const step = skill.duration > 0 ? Math.round(Math.max(0, Math.min(1, skill.cool / skill.duration)) * 90) : 0;
        if (step === this.lastStep) {
            return;
        }
        this.lastStep = step;
        this.cool.clear();
        if (step > 0) {
            this.cool.arc(0, 0, 24, Math.PI / 2, Math.PI / 2 - step * Math.PI / 45, false);
            this.cool.lineTo(0, 0);
            this.cool.close();
            this.cool.fill();
        }
    }
}

/** 独立的爆头、连杀读数，彼此不刷新计时。 */
class ComboCounter {
    private readonly node: Node;
    private readonly value: BaseLabel;
    private readonly timer: BaseSprite;

    constructor(parent: Node, ui: HudElements, private readonly name: string, y: number, warm: boolean) {
        this.node = ui.node(parent, name, 79, y, 137, 39);
        const pen = this.node.addComponent(Graphics);
        pen.fillColor = new Color(11, 23, 30, 184);
        pen.roundRect(-67, -18, 134, 36, 7);
        pen.fill();
        this.value = ui.readout(this.node, name + '次数', 68, 15, 125, 23, warm ? '#ffdf88' : '#affff1');
        this.timer = ui.bar(this.node, warm ? 'wave' : 'charge', 68, 34, 112, 3);
    }

    /** 只在计时窗口中展示。 */
    update(count: number, remaining: number, seconds: number): void {
        this.node.active = count > 0 && remaining > 0;
        if (this.node.active) {
            this.value.setText(this.name + ' ×' + count);
            this.timer.fillRange = remaining / seconds;
        }
    }
}

/** 固定机位守点。空白区域交给下层战场，只有模式按钮和弹窗拦截触摸。 */
export class BattleHud {
    private readonly root = new Node('守关界面');
    private readonly field: Node;
    private readonly panel: HudPanel;
    private readonly choices: HudChoices;
    private readonly wave: BaseLabel;
    private readonly progress: BaseLabel;
    private readonly xp: BaseSprite;
    private readonly bossHp: BaseSprite;
    private readonly shield: BaseSprite;
    private readonly head: ComboCounter;
    private readonly kill: ComboCounter;
    private readonly wall: BaseLabel;
    private readonly wallBar: BaseSprite;
    private readonly weapon: BaseLabel;
    private readonly ammo: BaseLabel;
    private readonly ammoBar: BaseSprite;
    private readonly extras: BaseLabel[] = [];
    private readonly slots: SkillSlot[] = [];
    private readonly ui: HudElements;
    private readonly aimButton: BaseSprite;
    private readonly aimMode: BaseLabel;
    private readonly notice: BaseLabel;
    private readonly fade: UIOpacity;
    private readonly crosshair: Graphics;
    private readonly pad: Graphics;
    private startX = 0;
    private startY = 0;
    private readonly ink = new Color(2, 15, 22, 210);
    private readonly ivory = new Color(255, 250, 223);
    private readonly orange = new Color(255, 145, 33);
    private readonly red = new Color(255, 71, 44);
    private readonly jade = new Color(86, 255, 235);
    private readonly gold = new Color(255, 223, 146);
    private lastKills = 0;
    private killUntil = 0;

    constructor(parent: Node, private readonly battle: Battle, art: (path: string) => SpriteFrame, font: Font, private readonly sound: (id: string) => boolean, giveUp: () => void) {
        this.root.active = false;
        this.root.layer = parent.layer;
        this.root.addComponent(UITransform).setContentSize(540, 960);
        parent.addChild(this.root);
        const ui = new HudElements(art, font);
        this.ui = ui;
        const field = ui.node(this.root, '战斗', 270, 480, 540, 960);
        this.field = field;
        this.decorate(field.addComponent(Graphics));
        this.wave = ui.readout(field, '波次', 270, 32, 236, 30, '#fff1c1');
        this.progress = ui.readout(field, '等级或首领', 270, 68, 366, 19, '#fff2ce', 'body');
        this.progress.isBold = true;
        this.xp = ui.bar(field, 'experience', 270, 94, 388, 9);
        this.bossHp = ui.bar(field, 'bossHealth', 270, 94, 388, 9);
        this.shield = ui.bar(field, 'charge', 270, 104, 388, 4);
        ui.button(ui.sprite(field, 'pause', 500, 43, 64, 64).node).on(Button.EventType.CLICK, this.onPause, this);
        this.head = new ComboCounter(field, ui, '爆头', 134, true);
        this.kill = new ComboCounter(field, ui, '连杀', 178, false);
        for (let i = 0; i < 6; i++) {
            this.slots.push(new SkillSlot(field, ui, i));
        }
        this.wallBar = ui.bar(field, 'health', 270, 919, 450, 14);
        this.wall = ui.readout(field, '城墙', 270, 940, 345, 18, '#fff2c6', 'body');
        this.wall.isBold = true;
        this.weapon = ui.readout(field, '武器', 103, 836, 192, 23, '#ffdf96');
        this.ammo = ui.readout(field, '中央弹量', 103, 867, 179, 22, '#ffffff', 'body');
        this.ammo.isBold = true;
        this.ammoBar = ui.bar(field, 'ammo', 103, 888, 164, 7);
        for (let i = 1; i <= 4; i++) {
            this.extras.push(ui.readout(field, '副枪换弹' + i, 270, 783, 104, 16, '#c7fff4', 'body'));
        }
        this.aimButton = ui.sprite(field, 'primary', 450, 857, 158, 79);
        ui.button(this.aimButton.node).on(Button.EventType.CLICK, this.onMode, this);
        this.aimMode = ui.label(this.aimButton.node, '瞄准模式', 79, 37, 128, 23, '#402717');
        this.notice = ui.readout(field, '战斗提示', 286, 164, 267, 24, '#ffedac');
        this.fade = this.notice.node.addComponent(UIOpacity);
        this.crosshair = ui.node(field, '准星与弱点', 270, 480, 540, 960).addComponent(Graphics);
        this.pad = ui.node(field, '瞄准轮盘', 270, 480, 540, 960).addComponent(Graphics);
        this.panel = new HudPanel(this.root, ui, battle, sound, giveUp);
        this.panel.node.active = false;
        this.choices = new HudChoices(this.root, ui, battle);
        this.update();
        this.root.active = true;
    }

    /** 只绘制一次战斗面板的墨色渐层和金线。 */
    private decorate(pen: Graphics): void {
        for (let i = 0; i < 28; i++) {
            const alpha = 1 - i / 28;
            pen.fillColor = new Color(2, 20, 26, Math.floor(224 * alpha));
            pen.rect(-270, 474 - i * 6, 540, 6.2);
            pen.rect(-270, -480 + i * 6, 540, 6.2);
            pen.fill();
        }
        for (const sign of [-1, 1]) {
            pen.lineWidth = 1;
            pen.strokeColor = this.gold;
            pen.moveTo(sign * 101, 448);
            pen.lineTo(sign * 148, 448);
            pen.lineTo(sign * 156, 456);
            pen.lineTo(sign * 176, 456);
            pen.lineTo(sign * 185, 448);
            pen.lineTo(sign * 194, 448);
            pen.moveTo(sign * 119, 444);
            pen.lineTo(sign * 160, 444);
            pen.lineTo(sign * 169, 452);
            pen.stroke();
        }
        this.track(pen, 386, 390, 11);
        this.track(pen, -439, 452, 16);
    }

    private track(pen: Graphics, y: number, width: number, height: number): void {
        const edge = width / 2;
        pen.fillColor = this.ink;
        pen.rect(-edge, y - height / 2, width, height);
        pen.fill();
        pen.strokeColor = this.gold;
        pen.lineWidth = 1.5;
        pen.rect(-edge, y - height / 2, width, height);
        pen.stroke();
        pen.fillColor = this.gold;
        for (const sign of [-1, 1]) {
            const x = sign * (edge + 2);
            pen.moveTo(x - 6, y);
            pen.lineTo(x, y + 6);
            pen.lineTo(x + 6, y);
            pen.lineTo(x, y - 6);
            pen.close();
            pen.fill();
        }
    }

    /** 战斗区域的首指起点不动，拇指在盘内跟随触摸。轮盘本身不收事件。 */
    wheel(x: number, y: number, start = false): void {
        if (this.battle.mode !== 'fight') {
            return;
        }
        if (start) {
            this.startX = x;
            this.startY = y;
        }
        const pen = this.pad;
        pen.clear();
        pen.node.active = true;
        const dx = x - this.startX;
        const dy = y - this.startY;
        const ratio = Math.min(1, 39 / Math.max(1, Math.hypot(dx, dy)));
        const px = this.startX - 270;
        const py = 480 - this.startY;
        pen.fillColor = new Color(5, 32, 41, 112);
        pen.circle(px, py, 58);
        pen.fill();
        pen.strokeColor = new Color(247, 228, 166, 177);
        pen.lineWidth = 1.5;
        pen.circle(px, py, 58);
        pen.circle(px, py, 49);
        pen.stroke();
        pen.fillColor = new Color(154, 255, 243, 153);
        pen.circle(px + dx * ratio, py - dy * ratio, 18);
        pen.fill();
        pen.strokeColor = this.ivory;
        pen.circle(px + dx * ratio, py - dy * ratio, 18);
        pen.stroke();
        const area = Rules.aimRect;
        for (const left of [true, false]) {
            for (const top of [true, false]) {
                const cx = (left ? area.left : area.right) - 270;
                const cy = 480 - (top ? area.top : area.bottom);
                pen.moveTo(cx + (left ? 25 : -25), cy);
                pen.lineTo(cx, cy);
                pen.lineTo(cx, cy + (top ? -25 : 25));
            }
        }
        pen.strokeColor = new Color(255, 219, 123, 165);
        pen.stroke();
    }

    /** 松手或弹窗时仅收盘，不改准星位置。 */
    hideWheel(): void {
        this.pad.node.active = false;
    }

    /** 只处理战中界面，胜负结算由关卡入口接管。 */
    update(): void {
        const mode = this.battle.mode;
        this.field.active = mode === 'fight';
        if (!this.field.active) {
            this.hideWheel();
        }
        if (mode === 'pause' && !this.panel.node.active) {
            this.panel.open();
        }
        this.panel.node.active = mode === 'pause';
        this.choices.update();
        if (this.field.active) {
            this.refreshField();
        } else if (this.panel.node.active) {
            this.panel.refreshSound();
        }
    }

    /** 将快捷键限定在当前弹窗，不改变玩家站位。 */
    keyDown(key: KeyCode): void {
        const mode = this.battle.mode;
        if (mode === 'choice' || mode === 'chest') {
            this.choices.keyDown(key);
        } else if (mode === 'pause') {
            this.panel.keyDown(key);
        } else if (mode === 'fight') {
            if (key === KeyCode.KEY_A) {
                this.onMode();
            } else if (key === KeyCode.KEY_P || key === KeyCode.ESCAPE) {
                this.onPause();
            }
        }
    }

    /** 关卡退出时随节点销毁点击监听。 */
    dispose(): void {
        if (isValid(this.root, true)) {
            this.root.destroy();
        }
    }

    private onPause(): void {
        this.hideWheel();
        this.battle.pause();
    }

    private onMode(): void {
        this.sound('click');
        this.battle.toggleAuto();
    }

    /** 战场顶部同一位置只显示一根主条，首领护盾为紧贴的细线。 */
    private refreshField(): void {
        const battle = this.battle;
        const p = battle.p;
        this.wave.setText(battle.waveName);
        const boss = battle.foes.find(foe =>
            foe.boss && !foe.dead && foe.hp > 0
        );
        this.xp.node.active = !boss;
        this.bossHp.node.active = !!boss;
        this.shield.node.active = !!boss && boss.shield > 0;
        if (boss) {
            this.progress.setText(boss.name + '　' + Math.ceil(boss.hp) + ' / ' + boss.maxHp);
            this.bossHp.fillRange = boss.hp / boss.maxHp;
            this.shield.fillRange = boss.maxShield > 0 ? boss.shield / boss.maxShield : 0;
        } else if (battle.needed > 0) {
            this.progress.setText('Lv.' + p.level + '　经验 ' + p.xp + ' / ' + battle.needed);
            this.xp.fillRange = p.xp / battle.needed;
        } else {
            this.progress.setText('Lv.' + p.level + '　已满级');
            this.xp.fillRange = 1;
        }
        this.head.update(battle.headCombo, battle.headTime, Rules.headWindow);
        this.kill.update(battle.combo, battle.comboTime, Rules.killWindow);
        this.wall.setText('城墙　' + Math.ceil(p.hp) + ' / ' + p.maxHp);
        this.wallBar.fillRange = p.hp / p.maxHp;
        for (let i = 0; i < this.slots.length; i++) {
            this.slots[i].update(battle.skills[i]);
        }
        this.refreshGuns();
        this.ui.frame(this.aimButton, battle.auto ? 'primary' : 'secondary');
        this.aimMode.setText(battle.auto ? '自动瞄准' : '手动瞄准');
        this.aimMode.color = battle.auto ? this.ink : this.ivory;
        let text = battle.notice;
        let opacity = Math.min(1, battle.notifyTime * 3.5, (battle.noticeLength - battle.notifyTime) * 12);
        if (boss && boss.weakTime > 0 && boss.weakHp > 0) {
            text = battle.lockedWeak ? '击破弱点 · 打断蓄能' : '点击红框 · 集火弱点';
            opacity = 1;
        } else if (battle.notifyTime <= 0 && battle.clock < 4.5) {
            text = '轻点锁敌 · 拖动瞄准';
            opacity = Math.min(1, 4.5 - battle.clock);
        }
        this.notice.setText(text);
        this.fade.opacity = Math.round(255 * Math.max(0, opacity));
        this.drawAim();
    }

    /** 中央枪始终展示实弹数，其余枪只在换弹期间于对应枪位显示进度。 */
    private refreshGuns(): void {
        const battle = this.battle;
        const count = battle.guns.length;
        const center = battle.guns[0];
        if (!center) {
            return;
        }
        const prefix = count > 1 ? '中　' : '';
        this.weapon.setText(battle.weaponName + ' Lv.' + battle.weaponLevel + '  ×' + count);
        this.ammo.setText(prefix + center.ammo + ' / ' + center.clip);
        this.ammoBar.fillRange = center.reload || center.ammo / center.clip;
        for (let i = 0; i < this.extras.length; i++) {
            const label = this.extras[i];
            const gun = battle.guns[i + 1];
            label.node.active = !!gun && gun.reload > 0;
            if (label.node.active) {
                const column = (i % 2 ? 1 : -1) * (1 + Math.floor(i / 2));
                label.node.setPosition(column * (count >= 4 ? 105 : 161), -303);
                label.setText('换弹 ' + Math.floor(gun.reload * 100) + '%');
            }
        }
    }

    /** 四角锁框与准星独立。首领弱点窗口无数字倒计时，未锁定也有红框。 */
    private brackets(x: number, y: number, radius: number, color: Color): void {
        const pen = this.crosshair;
        for (let pass = 0; pass < 2; pass++) {
            pen.strokeColor = pass ? color : this.ink;
            pen.lineWidth = pass ? 3 : 5;
            for (const sx of [-1, 1]) {
                for (const sy of [-1, 1]) {
                    pen.moveTo(x + sx * radius * 0.49, y + sy * radius);
                    pen.lineTo(x + sx * radius, y + sy * radius);
                    pen.lineTo(x + sx * radius, y + sy * radius * 0.49);
                }
            }
            pen.stroke();
        }
    }

    /** 准星只读战斗层的受限坐标。手动为白，系统锁为青，临时集火为橙。 */
    private drawAim(): void {
        const battle = this.battle;
        const p = battle.p;
        const pen = this.crosshair;
        pen.clear();
        const x = p.crossX - 270;
        const y = 480 - p.crossY;
        let color = this.ivory;
        if (battle.lockedId !== null) {
            color = this.orange;
        } else if (battle.auto && battle.targetId !== null) {
            color = this.jade;
        }
        if (color !== this.ivory) {
            this.brackets(x, y, battle.lockedWeak ? 35 : 30, color);
        }
        let hit = false;
        for (const foe of battle.foes) {
            if (foe.hit > 0) {
                hit = true;
            }
            if (foe.boss && !foe.dead && foe.weakTime > 0 && foe.weakHp > 0) {
                const point = battle.project(battle.weakPoint(foe));
                const cx = point.x - 270;
                const cy = 480 - point.y;
                this.brackets(cx, cy, 22 + 2 * Math.sin(battle.clock * 8), this.red);
                pen.fillColor = this.ink;
                pen.rect(cx - 23, cy - 29, 46, 5);
                pen.fill();
                pen.fillColor = this.red;
                pen.rect(cx - 22, cy - 28, 44 * foe.weakHp / foe.weakMax, 3);
                pen.fill();
            }
        }
        const gap = 6 + p.fire * 4;
        for (let pass = 0; pass < 2; pass++) {
            pen.lineWidth = pass ? 2 : 4;
            pen.strokeColor = pass ? color : this.ink;
            for (const sign of [-1, 1]) {
                pen.moveTo(x + sign * gap, y);
                pen.lineTo(x + sign * (gap + 8), y);
                pen.moveTo(x, y + sign * gap);
                pen.lineTo(x, y + sign * (gap + 8));
            }
            pen.stroke();
        }
        pen.fillColor = color;
        pen.circle(x, y, 2.2);
        pen.fill();
        if (this.lastKills !== battle.kills) {
            this.lastKills = battle.kills;
            this.killUntil = battle.kills ? battle.clock + 0.16 : 0;
        }
        if (hit || battle.clock < this.killUntil) {
            pen.strokeColor = battle.clock < this.killUntil ? this.red : this.gold;
            pen.lineWidth = 2;
            for (const sx of [-1, 1]) {
                for (const sy of [-1, 1]) {
                    pen.moveTo(x + 7 * sx, y + 7 * sy);
                    pen.lineTo(x + 13 * sx, y + 13 * sy);
                }
            }
            pen.stroke();
        }
        if (p.reload > 0) {
            pen.strokeColor = this.jade;
            pen.lineWidth = 2;
            pen.arc(x, y, 19, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * p.reload, false);
            pen.stroke();
        }
    }
}
