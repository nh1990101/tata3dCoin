import { Color, EventTouch, Graphics, Node, SpriteFrame, UIOpacity, UITransform, Vec3 } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { CoinTable, lottery, TableNotice, treasures } from './CoinTable';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import { FadingPlate, HallUI } from './HallUI';
import { Journey } from './Journey';
import { CoinSurge } from './CoinSurge';
import { ReceiptFloats } from './ReceiptFloats';

interface RelicDrop {
    icon: BaseSprite;
    x: number;
    start: number;
    color: Color;
}

const navNames = ['悬赏', '仓库', '关卡挑战', '布阵', '养成'];
const navActions = ['bounty', 'vault', 'map', 'roster', 'growth'];
const navX = [54, 150, 270, 390, 486];
const hintColor = ['#a4ffdc', '#afffff', '#ffdb81', '#ff9862'];
const coinColor = ['#ffc65a', '#c6e1ef', '#ffdd62', '#bd72fc', '#fc4643'];
const cargoColor: Record<string, string> = { diamond: '#7ff8ff', material: '#73ffe1', equipment: '#f099ff', weapon: '#ff7460' };
const firstHint = '轻点台面选路投币  ·  推下彩色法宝直接入库';

/** 聚宝阁的透明窗口下方为独立透视相机，所有机台坐标与结算均由固定步推进。 */
export class CoinPusher {
    readonly root: Node;
    private readonly player: Journey;
    private readonly level: BaseLabel;
    private readonly xp: BaseLabel;
    private readonly bar: Graphics;
    private readonly score: BaseLabel;
    private readonly hint: BaseLabel;
    private readonly stock: BaseLabel;
    private readonly grade: BaseLabel;
    private readonly feed: BaseLabel;
    private readonly multiplier: BaseLabel;
    private readonly muted: BaseLabel;
    private readonly label: BaseLabel;
    private readonly banner: Node;
    private readonly titleOpacity: UIOpacity;
    private readonly double: BaseLabel;
    private readonly light: Graphics;
    private readonly eventIcons: Node[] = [];
    private readonly pendings: BaseLabel[] = [];
    private readonly floating: ReceiptFloats;
    private readonly surge: CoinSurge;
    private noteAt = -90;
    private note = 0;
    private readonly bannerOpacity: FadingPlate;
    private readonly prizeOpacity: FadingPlate;
    private bannerStart = 0;
    private readonly rewardPanel: Node;
    private readonly rewardIcon: BaseSprite;
    private readonly rewardName: BaseLabel;
    private readonly rewardEffect: BaseLabel;
    private readonly rewardTotal: BaseLabel;
    private readonly spark = new Array<{ x: number; y: number; start: number; color: Color }>();
    private readonly drops: RelicDrop[] = [];
    private readonly prizes: TableNotice[] = [];
    private currentPrize: TableNotice | null = null;
    private coinHint = '';
    private coinHintUntil = 0;
    private readonly local = new Vec3();
    private readonly area: UITransform;
    private finger: number | null = null;
    private streak = 0;
    private lastDrop = -100;
    private focusUntil = 0;
    private keepPrize = 0;
    private lastLand = -100;
    private keyboardHeld = false;
    private readonly notices: TableNotice[] = [];
    private nextBanner = 0;
    private selected = -1;
    private xpKey = '';
    private status = firstHint;
    private highlight = 0;
    private soundAt = 0;
    private pulse = 0;
    private prizeFrame = -60;
    private prizeTier = 0;
    private prizeLane = 0;
    private oldFrame = -1;

    constructor(parent: Node, private readonly table: CoinTable, ui: HallUI, private readonly sound: (id: string) => boolean, private readonly art: (path: string) => SpriteFrame) {
        this.player = table.player;
        const panel = ui.sprite(parent, 'Hall', 270, 480, 540, 960).node;
        this.root = panel;
        this.area = panel.getComponent(UITransform)!;
        const board = ui.node(panel, '点按或滑动选择落点', 270, 407, 508, 458);
        board.on(Node.EventType.TOUCH_START, this.touchBoard, this);
        board.on(Node.EventType.TOUCH_MOVE, this.dragBoard, this);
        board.on(Node.EventType.TOUCH_END, this.endTouch, this);
        board.on(Node.EventType.TOUCH_CANCEL, this.cancelTouch, this);
        this.level = ui.caption(panel, '', 84, 26, 132, 21, '#ffdea1', true);
        this.xp = ui.caption(panel, '', 227, 27, 148, 16, '#e1f4dd');
        this.bar = ui.node(panel, '成长节点', 157, 53, 267, 24).addComponent(Graphics);
        ui.hit(panel, 'growth', 157, 38, 284, 63);
        const rank = ui.box(panel, 389, 39, 155, 50, '#164548', '#b99b5f').node;
        this.score = ui.caption(rank, '', 77, 25, 141, 18, '#ffebac');
        ui.bind(rank, 'rank');
        const audio = ui.box(panel, 497, 39, 43, 50, '#0f3035', '#b99b5f').node;
        this.muted = ui.caption(audio, '', 21.5, 25, 36, 24, '#f9dea1', true);
        ui.bind(audio, 'mute');
        for (const x of [42, 498]) {
            ui.pool(panel, 'lantern', x, 130, 57, 92);
        }
        this.titleOpacity = ui.caption(panel, '聚 宝 阁', 270, 127, 176, 40, '#ffedb4', true).node.addComponent(UIOpacity);
        ui.box(panel, 107, 150, 82, 29, '#071f27fa', '#cca453', 5);
        ui.box(panel, 433, 150, 82, 29, '#071f27fa', '#cca453', 5);
        this.grade = ui.caption(panel, '', 107, 150, 77, 16, '#ffeaab');
        this.double = ui.caption(panel, '', 433, 150, 76, 16, '#ffeb8c');
        this.hint = ui.caption(panel, '', 270, 658, 443, 17, '#bdf2dc');
        for (let i = 0; i < 8; i++) {
            const x = 42.5 + 65 * i;
            const icon = ui.sprite(panel, 'sigil' + i, x, 707, 36, 36).node;
            this.eventIcons.push(icon);
            const event = lottery[i];
            ui.caption(panel, event.title, x, 742, 56, 16, '#ffe9b9');
            this.pendings.push(ui.readout(panel, '进度', x + 17, 693, 35, 14, '#fff8c7', 'number'));
            ui.hit(panel, 'event' + i, x, 722, 61, 75);
        }
        this.multiplier = ui.caption(panel, '', 71, 811, 90, 30, '#fff1b4', true);
        ui.caption(panel, '切换倍率', 71, 840, 88, 15, '#b6e7d1');
        ui.hit(panel, 'multiplier', 71, 820, 114, 70);
        const shot = ui.pool(panel, 'feed', 327, 808, 380, 75).node;
        this.feed = ui.caption(shot, '投  币', 141, 36, 139, 37, '#592a0e', true);
        ui.caption(shot, '连投', 272, 37, 54, 17, '#643319');
        ui.button(shot);
        shot.on(Node.EventType.TOUCH_START, this.touchFeed, this);
        shot.on(Node.EventType.TOUCH_END, this.endTouch, this);
        shot.on(Node.EventType.TOUCH_CANCEL, this.cancelTouch, this);
        this.stock = ui.caption(panel, '', 327, 852, 373, 16, '#fff1c7');
        for (let i = 0; i < navX.length; i++) {
            const center = i === 2;
            const w = center ? 132 : 89;
            const key = ui.hit(panel, navActions[i], navX[i], 916, w, 84);
            ui.sprite(key, 'sigil' + (8 + i), w / 2, 25, center ? 41 : 33, center ? 41 : 33);
            ui.caption(key, navNames[i], w / 2, 61, w - 6, center ? 25 : 21, center ? '#fff2bd' : '#c4e9d6', true);
        }
        this.surge = new CoinSurge(panel, ui);
        this.light = ui.node(panel, '跑灯', 270, 480, 540, 960).addComponent(Graphics);
        for (let i = 0; i < 6; i++) {
            const icon = ui.pool(panel, 'icon_sword', 270, 556, 51, 51);
            icon.node.active = false;
            this.drops.push({ icon, x: 0, start: -100, color: new Color() });
        }
        this.bannerOpacity = ui.fadingBox(panel, 270, 111, 365, 48, '#092128fc', '#efbe63');
        this.banner = this.bannerOpacity.node;
        this.label = ui.caption(this.banner, '', 182, 25, 339, 26, '#ffdb82', true);
        this.banner.active = false;
        this.prizeOpacity = ui.fadingBox(panel, 270, 721, 527, 85, '#07262cff', '#ffd382', 11);
        this.rewardPanel = this.prizeOpacity.node;
        this.rewardIcon = ui.pool(this.rewardPanel, 'icon_sword', 55, 42, 75, 75);
        this.rewardName = ui.caption(this.rewardPanel, '', 191, 26, 186, 29, '#ffe088', true);
        this.rewardEffect = ui.caption(this.rewardPanel, '', 228, 60, 275, 18, '#fff0cb');
        this.rewardTotal = ui.caption(this.rewardPanel, '', 436, 43, 148, 27, '#ffda7a', true);
        this.rewardPanel.active = false;
        this.floating = new ReceiptFloats(ui, panel);
        this.table.onNotice = this.receive.bind(this);
        this.update(0);
    }

    private select(event: EventTouch): void {
        const location = event.getUILocation();
        this.local.set(location.x, location.y, 0);
        this.area.convertToNodeSpaceAR(this.local, this.local);
        const width = 206 - Math.max(-135, Math.min(165, this.local.y)) * 0.255;
        this.table.aim(this.local.x / width * 9 + 4.5);
        this.focusUntil = this.table.data.frame + 32;
    }

    private touchBoard(event: EventTouch): void {
        if (this.finger !== null || this.keyboardHeld || this.table.settling) {
            return;
        }
        this.finger = event.getID();
        this.select(event);
        this.press();
    }

    private dragBoard(event: EventTouch): void {
        if (this.finger === event.getID() && this.table.held) {
            this.select(event);
        }
    }

    private touchFeed(event: EventTouch): void {
        if (this.finger === null && !this.keyboardHeld && !this.table.settling) {
            this.finger = event.getID();
            this.press();
        }
    }

    private endTouch(event: EventTouch): void {
        if (this.finger === event.getID()) {
            this.finger = null;
            this.table.release();
        }
    }

    private cancelTouch(event: EventTouch): void {
        if (this.finger === event.getID()) {
            this.cancelInput();
        }
    }

    /** 键盘和触摸使用同一扣款、冷却和补给入口。 */
    key(pressed: boolean): void {
        if (pressed && this.finger === null && !this.keyboardHeld && !this.table.settling) {
            this.keyboardHeld = true;
            this.press();
        } else if (!pressed && this.keyboardHeld) {
            this.keyboardHeld = false;
            this.table.release();
        }
    }

    changeLane(delta: number): void {
        if (!this.table.settling) {
            this.table.aim(this.table.targetLane + delta);
            this.focusUntil = this.table.data.frame + 44;
        }
    }

    cancelInput(): void {
        this.keyboardHeld = false;
        this.finger = null;
        this.table.release(true);
    }

    /** 只在首次真实接触播放，落币雨限频，投出与落地采用不同声响。 */
    land(x: number, y: number, kind: string): void {
        const tick = this.table.data.frame;
        if (tick - this.lastLand >= 5) {
            this.lastLand = tick;
            this.sound(kind === 'coin' ? 'strike' : 'coin');
        }
        if (!this.player.lowFx && this.spark.length < 14) {
            this.spark.push({ x, y, start: tick, color: new Color(255, 220, 110) });
        }
    }

    private press(): void {
        if (this.table.settling) {
            return;
        }
        if (this.player.coins === 0 && this.player.refill()) {
            this.sound('prize');
            this.tip('补给到账 · 战币 +30');
            this.table.dirty = true;
            return;
        }
        this.table.press();
    }

    /** 调试恢复或切页时丢弃旧的演出，不回写库存、奖励和触发进度。 */
    public clearFeedback(): void {
        this.cancelInput();
        this.keepPrize = 0;
        this.currentPrize = null;
        this.prizes.length = 0;
        this.rewardPanel.active = false;
        this.banner.active = false;
        this.titleOpacity.opacity = 255;
        this.notices.length = 0;
        this.nextBanner = 0;
        this.streak = 0;
        this.lastDrop = -100;
        this.lastLand = -100;
        this.focusUntil = 0;
        this.coinHintUntil = 0;
        this.status = firstHint;
        this.highlight = 0;
        this.selected = -1;
        this.soundAt = 0;
        this.pulse = 0;
        this.prizeFrame = -60;
        this.oldFrame = -1;
        this.xpKey = '';
        this.spark.length = 0;
        this.light.clear();
        for (const drop of this.drops) {
            drop.icon.node.active = false;
        }
        this.floating.clear();
        this.surge.clear();
        this.noteAt = -90;
        this.note = 0;
    }

    /** 暂停开新组时清掉旧的跑灯与提示，回到机台不重复展示旧奖励。 */
    drain(): void {
        this.clearFeedback();
        this.table.drain();
    }

    tip(message: string): void {
        this.status = message;
        this.highlight = this.table.data.frame + 156;
    }

    /** 取结算时原物体的颜色，不受后排补位币或当前库存品质影响。 */
    private receiptTint(event: TableNotice): string {
        const relic = treasures[event.grade - 4];
        if (relic) {
            return relic.color;
        }
        const item = event.entity;
        if (item && item.kind === 'coin') {
            return coinColor[item.quality - 1];
        }
        return cargoColor[item?.kind || ''] || '#ffdc68';
    }

    /** 法宝沿自己的入库位置向下缩小。节点固定复用，奖励面板另行按先后展示。 */
    private collectRelic(event: TableNotice, tick: number): void {
        const relic = treasures[event.grade - 4];
        let drop = this.drops[0];
        for (const entry of this.drops) {
            if (!entry.icon.node.active) {
                drop = entry;
                break;
            }
            if (entry.start < drop.start) {
                drop = entry;
            }
        }
        drop.start = tick;
        drop.x = event.x * 1.066;
        drop.color.fromHEX(relic.color);
        drop.icon.setBorrowedFrame(this.art('Pool/icon_' + relic.key));
        drop.icon.node.active = true;
        if (!this.table.settling) {
            this.prizes.push(event);
        }
    }

    /** 多件同帧落袋也逐件展示，普通战币只更新连落数，不打断当前法宝。 */
    private advancePrize(tick: number): void {
        if (tick >= this.keepPrize) {
            const event = this.prizes.shift();
            this.currentPrize = event || null;
            if (event) {
                const relic = treasures[event.grade - 4];
                this.rewardName.setText(relic.name + '入库');
                this.rewardName.color = new Color().fromHEX(relic.color);
                this.rewardEffect.setText(relic.reward);
                this.rewardIcon.setBorrowedFrame(this.art('Pool/icon_' + relic.key));
                this.keepPrize = tick + 90;
            }
        }
        this.rewardPanel.active = !this.table.settling && this.currentPrize !== null;
        if (this.rewardPanel.active) {
            const age = tick + 90 - this.keepPrize;
            this.animateNotice(this.prizeOpacity, -241, age, this.keepPrize - tick);
            const scale = 1 + 0.1 * Math.sin(Math.PI * Math.min(1, age / 16));
            this.rewardIcon.node.setScale(scale, scale, 1);
        }
    }

    /** 淡入时只移动几像素，留出完整的静止阅读时间。队列和展示时长保持不变。 */
    private animateNotice(opacity: FadingPlate, y: number, age: number, left: number): void {
        const enter = Math.pow(1 - Math.min(1, (age + 1) / 10), 3);
        const exit = Math.pow(1 - Math.min(1, left / 12), 2);
        opacity.opacity = Math.round(255 * Math.min(1, (age + 1) / 6) * (1 - exit));
        opacity.node.setPosition(0, y - enter * 9 + exit * 6);
    }

    private receive(event: TableNotice): void {
        if (event.type === 'cast') {
            this.sound('gate');
            return;
        }
        if (event.type === 'info') {
            this.tip(event.title);
            return;
        }
        if (event.type === 'alert') {
            this.sound(event.title === 'shock' ? 'wave' : 'click');
            this.pulse = this.table.data.frame + 18;
            return;
        }
        if (event.type === 'collect') {
            const tick = this.table.data.frame;
            this.streak = tick - this.lastDrop < 42 ? this.streak + 1 : 1;
            this.lastDrop = tick;
            const relic = treasures[event.grade - 4];
            if (relic) {
                this.tip(event.title);
            } else if (this.streak >= 2) {
                this.tip('连落 ' + this.streak + ' 件   ·   ' + event.title);
            } else {
                this.tip('入库  ·  ' + event.title);
            }
            const tint = this.receiptTint(event);
            const highCoin = event.entity?.kind === 'coin' && event.entity.quality >= 4;
            if (relic) {
                this.collectRelic(event, tick);
            } else if (highCoin) {
                this.coinHint = event.title;
                this.coinHintUntil = tick + 66;
            }
            this.rewardTotal.setText(this.player.lowFx && this.streak > 1 ? '连落 ×' + this.streak : '法宝入手');
            if (relic || this.streak === 3 || this.streak === 8) {
                this.sound('jackpot');
            }
            // 同帧多枚取最高音，连投时按节拍上行，音高只跟随已有连落数。
            this.note = Math.min(6, this.streak);
            if (this.streak > 6) {
                this.note = 4 + (this.streak - 7) % 3;
            }
            const target = !relic && (!this.player.lowFx || highCoin) ? this.floating.show(event) : undefined;
            if (!this.player.lowFx && !this.table.settling) {
                this.surge.collect(tick, 270 + event.x * 1.066, tint, !!relic || highCoin, this.streak, target);
            }
            return;
        }
        if (event.type === 'win' && event.grade > 0) {
            this.prizeFrame = this.table.data.frame;
            this.prizeTier = event.grade;
            this.prizeLane = event.x;
        }
        this.sound(event.grade >= 2 ? 'jackpot' : 'prize');
        if (this.notices.length < 3) {
            this.notices.push(event);
        } else {
            this.notices[2] = { ...event, title: '连中多项 · 奖励持续入台' };
        }
    }

    private refreshXp(): void {
        const p = this.player;
        const key = p.level + '-' + p.xp + '-' + p.hero;
        if (key === this.xpKey) {
            return;
        }
        this.xpKey = key;
        this.level.setText(Journey.heroes[p.hero] + '  Lv.' + p.level);
        this.xp.setText('经验 ' + p.xp + ' / ' + p.need);
        const g = this.bar;
        g.clear();
        g.fillColor = new Color(1, 9, 16);
        g.roundRect(-133, -5, 266, 10, 4);
        g.fill();
        const w = 266 * p.xp / p.need;
        if (w > 0) {
            g.fillColor = new Color(91, 232, 184);
            g.rect(-133, -4, w, 8);
            g.fill();
        }
        for (let i = 1; i < 4; i++) {
            const x = 66.5 * i - 133;
            g.fillColor = i <= p.node ? new Color(255, 237, 147) : new Color(153, 112, 51);
            g.moveTo(x, 8);
            g.lineTo(x + 5, 0);
            g.lineTo(x, -8);
            g.lineTo(x - 5, 0);
            g.close();
            g.fill();
        }
    }

    private refreshLights(): void {
        const s = this.table.data;
        const pen = this.light;
        pen.clear();
        const flashing = s.frame < s.lightEnd;
        const n = (s.frame - s.lightStart) / Math.max(1, s.lightEnd - s.lightStart);
        const prize = s.lightSlots[0] || 0;
        let lit = -1;
        if (flashing) {
            lit = (prize + Math.floor(16 * (2 * n - n * n))) % 8;
            if (lit !== this.selected && s.frame > this.soundAt + 3) {
                this.soundAt = s.frame;
                this.sound('click');
            }
        } else if (s.frame % 180 < 10) {
            lit = 3 * Math.floor(s.frame / 180) % 8;
        }
        this.selected = lit;
        for (let i = 0; i < 8; i++) {
            const events = s.events.filter(event =>
                event.key === lottery[i].key
            );
            const shown = !flashing && (s.frame - s.lightEnd < 25 && s.lightSlots.includes(i) || events.some(e =>
                e.age >= 0
            ));
            const count = events.length;
            let tip = count > 1 ? '×' + count : '';
            const active = events[0];
            if (active && active.age >= 18 && count === 1) {
                const age = active.age - 18;
                if (i === 4 || i === 5 || i === 7) {
                    let end = 240;
                    if (i === 4) {
                        end = 234 + 18 * (active.quality - 1);
                    } else if (i === 5) {
                        end = 72 + 6 * (active.quality - 1);
                    }
                    tip = Math.max(0, (end - age) / 60).toFixed(1);
                } else if (i === 1 || i === 2) {
                    tip = String(active.left);
                }
            }
            if (i === 7 && this.table.towerBlocked && !count) {
                tip = '锁';
            }
            this.pendings[i].setText(tip);
            // 保留原有待机轮闪节奏，用轻微的亮边区别于跑灯和中奖金框。
            const idle = !flashing && !shown && i === lit;
            let scale = 1;
            let breath = 0;
            if (idle) {
                breath = Math.sin(Math.PI * (s.frame % 180 + 0.5) / 10);
                scale += 0.045 * breath;
            } else if (shown || i === lit) {
                scale = 1.16;
            }
            this.eventIcons[i].setScale(scale, scale, 1);
            if (i !== lit && !shown) {
                continue;
            }
            const x = 42.5 + i * 65 - 270;
            pen.lineWidth = idle ? 1.5 : 3;
            const edge = new Color().fromHEX(shown ? '#ffca54' : '#88ffdd');
            if (idle) {
                edge.a = Math.round(145 * breath);
            }
            pen.strokeColor = edge;
            pen.roundRect(x - 29, -277, 58, 72, 5);
            pen.stroke();
        }
        if (!this.player.lowFx) {
            this.drawSignals();
            this.surge.draw(s.frame, s.frame - this.prizeFrame, 270 + (this.prizeLane - 4.5) * 20.5, hintColor[this.prizeTier]);
        }
        this.drawDrops(s.frame);
        if (this.table.doubleSeconds > 0 || this.pulse > s.frame) {
            pen.strokeColor = new Color(255, 218, 103, 200);
            pen.lineWidth = 3;
            pen.roundRect(-247, -149, 494, 58, 7);
            pen.stroke();
        }
    }

    /** 保留掉落物原图及原色，两档画质都能看出离开台面的方向。 */
    private drawDrops(tick: number): void {
        const pen = this.light;
        for (const drop of this.drops) {
            const node = drop.icon.node;
            if (!node.active) {
                continue;
            }
            const progress = (tick - drop.start) / 28;
            if (progress >= 1) {
                node.active = false;
                continue;
            }
            const scale = 1 - 0.9 * progress * progress;
            const y = -77 - 70 * progress * progress;
            node.setPosition(drop.x, y, 0);
            node.setScale(scale, scale, 1);
            if (!this.player.lowFx) {
                drop.color.a = Math.round(238 * (1 - progress));
                pen.strokeColor = drop.color;
                pen.lineWidth = 3;
                pen.moveTo(drop.x, -55 - 34 * progress);
                pen.lineTo(drop.x, y);
                pen.stroke();
                pen.lineWidth = 2;
                pen.ellipse(drop.x, -77, 23 + 12 * progress, 9 + progress * 7);
                pen.stroke();
            }
        }
    }

    /** 中奖时从喷口亮起短促流光，落点和动作区提前亮圈。 */
    private drawSignals(): void {
        const s = this.table.data;
        const pen = this.light;
        this.drawContact(s.frame);
        const age = s.frame - this.prizeFrame;
        if (age >= 0 && age < 30) {
            const color = new Color().fromHEX(hintColor[this.prizeTier]);
            const x = (this.prizeLane - 4.5) * 20.5;
            for (let i = 0; i < 12; i++) {
                const radius = (25 + i * 2) * (1 + age / 30);
                const a = i * 2.4 + age * 0.04;
                color.a = (30 - age) * 8;
                pen.fillColor = color;
                pen.circle(x + radius * Math.cos(a), 265 - age * 3.5 + Math.sin(a) * radius * 0.6, 2.2);
                pen.fill();
            }
        }
        for (const e of s.events) {
            if (e.age < 0 || e.age >= 18 || e.key === 'small' || e.key === 'gift' || e.key === 'refill') {
                continue;
            }
            const z = e.key === 'air' || e.key === 'super' ? e.z : 230;
            const x = e.key === 'air' || e.key === 'super' ? e.x : 0;
            pen.strokeColor = new Color(255, 219, 107, 245 - 8 * e.age);
            pen.lineWidth = 2;
            pen.ellipse(x, 18 - (z - 230) * 0.68, 32 + e.age * 2.4, 15 + e.age);
            pen.stroke();
        }
    }

    /** 贴台短闪与掉落星屑只跟随物理事件，不让图标替代真实币的位置。 */
    private drawContact(tick: number): void {
        const pen = this.light;
        if (tick < this.focusUntil) {
            const x = (this.table.targetLane - 4.5) * 18;
            pen.strokeColor = new Color(117, 255, 217, 230);
            pen.lineWidth = 2;
            pen.moveTo(x - 11, 238);
            pen.lineTo(x, 229);
            pen.lineTo(x + 11, 238);
            pen.stroke();
        }
        for (let n = this.spark.length - 1; n >= 0; n--) {
            const burst = this.spark[n];
            const time = (tick - burst.start) / 12;
            if (time >= 1) {
                this.spark.splice(n, 1);
                continue;
            }
            const x = burst.x - 270;
            const y = 480 - burst.y;
            const opacity = Math.round((1 - time) * 243);
            burst.color.a = opacity;
            pen.strokeColor = burst.color;
            pen.lineWidth = 1.8;
            pen.ellipse(x, y - 8, 12 + time * 18, 4 + time * 7);
            pen.stroke();
            for (let i = 0; i < 7; i++) {
                const angle = i * 2.4 + n;
                const d = 34 * time;
                const dx = Math.cos(angle);
                const dy = Math.abs(Math.sin(angle));
                const px = x + dx * d;
                const py = y + dy * d - d * time * 0.81;
                pen.moveTo(px, py);
                pen.lineTo(px + 5 * dx, py + 5 * dy);
            }
            pen.stroke();
        }
    }

    /** 离开机台时暂停所有演出。UI 消费结果，永远不触发发奖。 */
    update(dt: number): void {
        const s = this.table.data;
        const p = this.player;
        if (this.note && s.frame >= this.noteAt) {
            this.sound('chime' + this.note);
            this.noteAt = s.frame + 5;
            this.note = 0;
        }
        this.refreshXp();
        const activity = p.researchActive ? '双榜' : '冲刺榜';
        this.score.setText(activity + '  ' + p.points + ' 分  ›');
        this.muted.setText(this.sound('isMuted') ? '静' : '音');
        this.grade.setText('悬赏 ' + p.tier + ' 阶');
        this.double.setText(this.table.doubleSeconds ? '×2  ' + this.table.doubleSeconds + 's' : Journey.coinNames[p.tier - 1] + '战币');
        this.stock.setText('库存  ' + p.coins + ' / ' + p.stockLimit + '   ·   每组消耗 ' + s.group + ' 枚');
        this.multiplier.setText('× ' + s.group + '  ▾');
        this.feed.setText(p.coins ? '投  币' : '领补给');
        let hint = this.status;
        const wait = Math.ceil((p.refillAt - Date.now()) / 1000);
        this.advancePrize(s.frame);
        if (this.table.settling) {
            hint = '结算中 · 待发 ' + s.pending.length + ' 枚 · 机关 ' + s.events.length + ' 项 · 等待落稳';
        } else if (this.currentPrize) {
            hint = this.currentPrize.title;
        } else if (this.coinHintUntil > s.frame) {
            hint = this.coinHint;
        } else if (!p.coins && wait > 0) {
            hint = '补给冷却 ' + wait + ' 秒 · 挑战关卡也能获得战币';
        } else if (p.shots >= p.bounty && p.paidBonus < 5 && this.highlight <= s.frame) {
            hint = '悬赏已达成 · 点击左下角领取升阶奖励';
        } else if (this.highlight > 0 && this.highlight <= s.frame) {
            hint = '点台面选路投币  ·  每投 12 枚补落一件法宝';
        }
        this.hint.setText(hint);
        if (this.oldFrame !== s.frame) {
            this.oldFrame = s.frame;
            this.refreshLights();
        }
        if (s.frame >= this.nextBanner) {
            const next = this.notices.shift();
            this.banner.active = !!next;
            if (next) {
                this.label.setText(next.title);
                this.label.color = new Color().fromHEX(hintColor[next.grade]);
                this.bannerStart = s.frame;
                this.nextBanner = s.frame + 60 + next.grade * 9;
            }
        }
        if (this.banner.active) {
            this.animateNotice(this.bannerOpacity, 369, s.frame - this.bannerStart, this.nextBanner - s.frame);
        }
        this.titleOpacity.opacity = this.banner.active ? 255 - this.bannerOpacity.opacity : 255;
        this.floating.update(dt);
    }
}
