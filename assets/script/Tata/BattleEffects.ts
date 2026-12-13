import { Color, Font, Graphics, Label, Node, UIOpacity, UITransform } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { AuraLayer } from './AuraLayer';
import type { Battle, BattleEffect, Foe } from './Battle';

interface Pixel {
    x: number;
    y: number;
}

interface Pulse {
    event: BattleEffect;
    start: number;
    duration: number;
}

interface DamageText {
    label: BaseLabel;
    alpha: UIOpacity;
    start: number;
    at: Pixel;
    id: number;
    amount: number;
    crit: boolean;
    magic: boolean;
    halfWidth: number;
}

const damageRows = [0, -1, 1, -2, 2, -3, 3];
const damageColumns = [1, -1, 0, 2, -2];

const tau = Math.PI * 2;
const rowX = [0.341, 0.223, 0.412];
const rowY = [0.159, 0.219, 0.246];

/** 战斗特效使用和准星相同的逻辑坐标，随战斗时钟冻结。 */
export class BattleEffects {
    private readonly pen: Graphics;
    private readonly aura: AuraLayer;
    private readonly impacts: Pulse[] = [];
    private readonly pulses: Pulse[] = [];
    private readonly flights: Pulse[] = [];
    private readonly labels: DamageText[] = [];
    private readonly tint = new Color();
    private readonly receive = this.enqueue.bind(this);
    private speedLines = false;
    private hurtUntil = 0;
    private lastTime = -1;

    constructor(parent: Node, private readonly battle: Battle, private readonly muzzles: Pixel[], private readonly brush: Font) {
        this.aura = new AuraLayer(parent, 20);
        const layer = new Node('灵光与剑阵');
        layer.layer = parent.layer;
        layer.addComponent(UITransform).setContentSize(540, 960);
        parent.addChild(layer);
        this.pen = layer.addComponent(Graphics);
        battle.onEffect = this.receive;
    }

    /** 新局清空未完成的轨迹和数字，保留已分配的节点。 */
    reset(): void {
        this.aura.clear();
        this.impacts.length = 0;
        this.pen.clear();
        this.pulses.length = 0;
        this.flights.length = 0;
        this.hurtUntil = 0;
        this.lastTime = -1;
        for (const text of this.labels) {
            text.label.node.active = false;
        }
    }

    /** 释放当前监听，避免场景退出后继续生成特效。 */
    dispose(): void {
        if (this.battle.onEffect === this.receive) {
            this.battle.onEffect = () => {};
        }
        this.aura.clear();
        this.pen.node.destroy();
    }

    private enqueue(event: BattleEffect): void {
        const start = this.battle.clock;
        let duration = event.duration ?? 0.4;
        if (event.kind === 'hurt') {
            this.hurtUntil = start + 0.37;
            return;
        }
        if (event.kind === 'sword') {
            this.flights[event.index] = { event, start, duration };
            return;
        }
        if (event.kind === 'hit') {
            this.damage(event);
            duration = event.dead ? 0.38 : 0.2;
            if (event.crit) {
                duration = Math.max(0.29, duration);
            }
        } else if (event.kind === 'beam') {
            duration = event.style === 'rain' ? 0.16 : 0.11;
        } else if (event.kind === 'coin') {
            duration = 0.88;
        }
        this.pulses.push({ event, start, duration });
    }

    private color(hex: string, opacity = 1): Color {
        this.tint.fromHEX(hex);
        this.tint.a = Math.round(255 * Math.min(1, Math.max(0, opacity)));
        return this.tint;
    }

    private move(x: number, y: number): void {
        this.pen.moveTo(x - 270, 480 - y);
    }

    private line(x: number, y: number): void {
        this.pen.lineTo(x - 270, 480 - y);
    }

    private stroke(hex: string, width: number, opacity: number): void {
        this.pen.strokeColor = this.color(hex, opacity);
        this.pen.lineWidth = width;
        this.pen.stroke();
    }

    private fill(hex: string, opacity: number): void {
        this.pen.fillColor = this.color(hex, opacity);
        this.pen.fill();
    }

    /** 以一端较厚、一端收锋的折面模拟笔触，偏移量控制飞白方向。 */
    private brushMark(x: number, y: number, dx: number, dy: number, width: number, hex: string, opacity: number): void {
        const length = Math.max(0.01, Math.sqrt(dx * dx + dy * dy));
        const nx = -dy * width / length;
        const ny = dx * width / length;
        this.move(x - dx, y - dy);
        this.line(x - dx * 0.55 - nx * 0.46, y - dy * 0.55 - ny * 0.46);
        this.line(x + dx * 0.28 - nx * 0.36, y + dy * 0.28 - ny * 0.36);
        this.line(x + dx, y + dy);
        this.line(x + dx * 0.16 + nx * 0.34, y + dy * 0.16 + ny * 0.34);
        this.line(x - dx * 0.68 + nx * 0.54, y - dy * 0.68 + ny * 0.54);
        this.pen.close();
        this.fill(hex, opacity);
    }

    /** 细长四角星，暗边在浅色天光前也能辨出交锋位置。 */
    private glint(x: number, y: number, reach: number, angle: number, hex: string, opacity: number): void {
        const dx = Math.cos(angle) * reach;
        const dy = Math.sin(angle) * reach;
        this.move(x + dx, y + dy);
        this.line(x + (dx - dy) * 0.15, y + (dy + dx) * 0.15);
        this.line(x - dy * 0.72, y + dx * 0.72);
        this.line(x - (dx + dy) * 0.15, y - (dy - dx) * 0.15);
        this.line(x - dx, y - dy);
        this.line(x - (dx - dy) * 0.15, y - (dy + dx) * 0.15);
        this.line(x + dy * 0.72, y - dx * 0.72);
        this.line(x + (dx + dy) * 0.15, y + (dy - dx) * 0.15);
        this.pen.close();
        this.fill(hex, opacity);
    }

    /** 保持同一套书法字形，用暖金、青玉和米白区分暴击、法术与普通伤害。 */
    private styleDamage(text: DamageText): void {
        const value = String(text.amount);
        const label = text.label;
        label.setText(value);
        label.outlineWidth = text.crit ? 3.6 : 2.8;
        if (text.crit) {
            label.color = this.color('#ffe374');
            label.outlineColor = this.color('#4b1008');
        } else {
            label.color = this.color(text.magic ? '#acffeb' : '#fff6da');
            label.outlineColor = this.color(text.magic ? '#073733' : '#301d15');
        }
        const half = Math.min(68, 5 + value.length * 10.5);
        text.halfWidth = Math.ceil(half * (text.crit ? 1.22 : 0.91));
    }

    /** 先在命中点两侧找空位，再向上下错排。只移动新数字，不扰动已有读数。 */
    private placeDamage(text: DamageText, hit: Pixel, now: number): void {
        const left = 73 + text.halfWidth;
        const right = 530 - text.halfWidth;
        const side = text.id % 2 ? 1 : -1;
        const offset = Math.max(43, text.halfWidth + 14);
        let best = Infinity;
        for (const row of damageRows) {
            const y = Math.max(242, Math.min(736, hit.y - 36 + row * 46));
            for (const column of damageColumns) {
                if (!column && Math.abs(y - hit.y) < 50) {
                    continue;
                }
                const x = Math.max(left, Math.min(right, hit.x + column * side * offset));
                if (Math.abs(x - hit.x) < text.halfWidth + 13 && Math.abs(y - hit.y) < 41) {
                    continue;
                }
                let overlap = 0;
                for (const other of this.labels) {
                    if (other === text || !other.label.node.active || now - other.start >= 0.64) {
                        continue;
                    }
                    const dx = text.halfWidth + other.halfWidth + 5 - Math.abs(other.at.x - x);
                    if (dx <= 0) {
                        continue;
                    }
                    const gap = 39 + (text.crit ? 5 : 0) + (other.crit ? 5 : 0);
                    const dy = gap - Math.abs(other.at.y - (now - other.start) * 24 - y);
                    if (dy > 0) {
                        overlap += dx * dy;
                    }
                }
                const distance = Math.abs(x - hit.x) + Math.abs(y - hit.y + 36);
                const score = overlap * 10 + distance;
                if (score < best) {
                    best = score;
                    text.at.x = x;
                    text.at.y = y;
                    if (!overlap && distance <= offset) {
                        return;
                    }
                }
            }
        }
    }

    /** 同一目标的合并窗口从首次命中开始，不因累计或转为暴击而重置。 */
    private damage(event: BattleEffect): void {
        const now = this.battle.clock;
        const id = event.target.id;
        let free: DamageText = null;
        let oldest = this.labels[0];
        for (const text of this.labels) {
            if (!text.label.node.active) {
                free = text;
            } else if (text.id === id && now - text.start < 0.1) {
                const oldWidth = text.halfWidth;
                text.amount += event.value;
                text.crit = text.crit || event.crit;
                this.styleDamage(text);
                if (text.halfWidth > oldWidth) {
                    this.placeDamage(text, this.battle.project(event.to), now);
                }
                return;
            }
            if (text.start < oldest.start) {
                oldest = text;
            }
        }
        if (!free && this.labels.length >= 22) {
            free = oldest;
        }
        if (!free) {
            const node = new Node('伤害');
            node.layer = this.pen.node.layer;
            node.addComponent(UITransform).setContentSize(136, 60);
            this.pen.node.addChild(node);
            const label = node.addComponent(BaseLabel);
            label.enableWrapText = false;
            label.overflow = Label.Overflow.SHRINK;
            if (this.brush) {
                label.font = this.brush;
            }
            label.fontSize = 34;
            label.lineHeight = 42;
            label.enableOutline = true;
            free = {
                label,
                alpha: node.addComponent(UIOpacity),
                start: now,
                at: { x: 0, y: 0 },
                id,
                amount: 0,
                crit: false,
                magic: false,
                halfWidth: 0
            };
            this.labels.push(free);
        }
        free.amount = event.value;
        free.start = now;
        free.id = id;
        free.crit = event.crit;
        free.magic = event.magic;
        this.styleDamage(free);
        this.placeDamage(free, this.battle.project(event.to), now);
        free.alpha.opacity = 255;
        free.label.node.active = true;
    }

    /** 暴击字后的小幅墨底和短金锋跟随同一读数淡去。 */
    private critSeal(text: DamageText, y: number, enter: number, opacity: number): void {
        const x = text.at.x;
        const w = (text.halfWidth + 11) * (0.48 + enter * 0.52);
        this.brushMark(x, y + 4, w, -7, 35, '#260f12', opacity * 0.92);
        this.brushMark(x - 6, y + 10, w * 0.95, -12, 13, '#fa3806', opacity);
        this.glint(x - w * 0.78, y + 4, 6 + 3 * enter, -0.16, '#ffe970', opacity);
        this.brushMark(x + 3, y + 10, w * 0.96, -5, 12, '#b32b0e', opacity * 0.95);
        this.brushMark(x + 1, y + 15, w * 0.91, -4, 2.8, '#ffb832', opacity);
        this.brushMark(x - w * 0.54, y + 19, w * 0.35, -2, 1.4, '#fff4a1', opacity);
        this.glint(x + w * 0.86, y + 10, 4 + 4 * enter, -0.23, '#fff6a6', opacity);
    }

    /** 数字快速弹入、轻微回落，留出阅读时间后连同描边一起淡出。 */
    private updateText(now: number): void {
        let seals = 0;
        for (const text of this.labels) {
            const node = text.label.node;
            if (!node.active) {
                continue;
            }
            const age = now - text.start;
            if (age >= 0.71) {
                node.active = false;
                continue;
            }
            const enter = Math.min(1, age / 0.085);
            const easeIn = 1 - (1 - enter) * (1 - enter);
            const settle = Math.min(1, Math.max(0, (age - 0.085) / 0.105));
            const fade = Math.max(0, (age - 0.43) / 0.28);
            const peak = text.crit ? 0.24 : 0.1;
            const pop = 0.76 + 0.24 * easeIn + peak * easeIn * (1 - settle) * (1 - settle);
            const size = (text.crit ? 1.18 : 0.86) * pop;
            const rise = 9 * easeIn + 24 * age + 17 * fade * fade;
            const opacity = 1 - fade * fade * (3 - 2 * fade);
            const spring = text.crit ? 0.085 * Math.sin(age * 39) * Math.exp(-age * 10) : 0;
            node.setScale(size * (1 - spring), size * (1 + spring), 1);
            node.setPosition(text.at.x - 270, 480 - text.at.y + rise);
            text.alpha.opacity = Math.round(255 * opacity);
            if (text.crit && seals < 5) {
                this.critSeal(text, text.at.y - rise, easeIn, opacity);
                seals++;
            }
        }
    }

    /** 投影地面法阵，裁掉越过相机的部分。 */
    private ring(event: BattleEffect, t: number): void {
        const radius = event.radius * (1 - Math.pow(1 - t, 3));
        let drawing = false;
        let visible = false;
        for (let i = 0; i <= 48; i++) {
            const angle = i * tau / 48;
            const z = event.to.z + radius * Math.sin(angle);
            if (z > 9.7) {
                drawing = false;
                continue;
            }
            const point = this.battle.project({ x: event.to.x + radius * Math.cos(angle), y: 0.09, z });
            if (drawing) {
                this.line(point.x, point.y);
                visible = true;
            } else {
                this.move(point.x, point.y);
                drawing = true;
            }
        }
        if (visible) {
            this.stroke(event.color, 3, (1 - t) * 0.9);
        }
    }

    private beam(event: BattleEffect, t: number): void {
        const from = event.from ? this.battle.project(event.from) : this.muzzles[event.slot ?? 0];
        const to = this.battle.project(event.to);
        if (event.slot !== undefined) {
            const radius = 18 * (1 - t) + 2;
            this.pen.circle(from.x - 270, 480 - from.y, radius);
            this.fill('#5dffe3', 0.37 * (1 - t));
            this.pen.circle(from.x - 270, 480 - from.y, radius * 0.45);
            this.fill('#fffdc9', 1 - t);
            return;
        }
        const arc = event.style === 'arc';
        const rain = event.style === 'rain';
        const color = rain ? '#ffb629' : '#20ffe8';
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const progress = event.from ? 0 : t * t;
        for (let pass = 0; pass < 3; pass++) {
            this.move(from.x + dx * progress, from.y + dy * progress);
            if (arc) {
                for (let k = 1; k < 7; k++) {
                    this.line(from.x + dx * k / 7 + 8 * Math.sin(k * 9 + t * 3), from.y + dy * k / 7 + 11 * Math.cos(k * 11 + t * 4));
                }
            }
            this.line(to.x, to.y);
            const glow = arc ? '#a595ff' : color;
            if (pass === 0) {
                this.stroke(glow, rain ? 24 : 12, (1 - t) * 0.33);
            } else if (pass === 1) {
                this.stroke(glow, rain ? 11 : 5, 1 - t);
            } else {
                this.stroke('#fffde7', rain ? 4 : 2, 1 - t);
            }
        }
        if (rain) {
            const angle = Math.atan2(dy, dx);
            this.blade(to.x - Math.cos(angle) * 49, to.y - Math.sin(angle) * 49, angle, 1.35, 1 - t, true);
        }
    }

    /** 出膛时从三维模型挂点过渡到实体弹丸，随后逐帧跟随命中判定使用的世界坐标。 */
    private shots(): void {
        // 依照现有枪位开火曲线点亮灵纹，扳机与弹道完全由战斗推进。
        for (const gun of this.battle.guns) {
            const point = this.muzzles[gun.slot];
            if (!point || gun.fire < 0.07) {
                continue;
            }
            const a = gun.fire * gun.fire;
            let tone = '#49ffde';
            if (this.battle.weaponName === '赤焰铳') {
                tone = '#ff9420';
            } else if (this.battle.weaponName === '破军弩') {
                tone = '#bd9cff';
            }
            this.aura.glow(point.x, point.y - 6, 153, 129, tone, a);
            this.aura.glow(point.x, point.y, 168, 21, '#fff7b0', a);
            this.glint(point.x, point.y, 31 * a, -0.3, '#fffcdf', a);
        }
        for (const bullet of this.battle.projectiles) {
            const muzzle = this.muzzles[bullet.slot];
            const point = this.battle.project(bullet);
            const blend = Math.min(1, bullet.age * bullet.speed / 4);
            const x = muzzle.x + (point.x - muzzle.x) * blend;
            const y = muzzle.y + (point.y - muzzle.y) * blend;
            const tail = Math.min(0.93, 0.14 + blend * 0.8);
            const startX = muzzle.x + (x - muzzle.x) * tail;
            const startY = muzzle.y + (y - muzzle.y) * tail;
            let glow = '#32ffe2';
            if (this.battle.weaponName === '赤焰铳') {
                glow = '#ff9b35';
            } else if (this.battle.weaponName === '破军弩') {
                glow = '#b4adff';
            }
            this.move(startX, startY);
            this.line(x, y);
            this.stroke(glow, 7, 0.53);
            this.move(startX, startY);
            this.line(x, y);
            this.stroke('#fffae4', 2.4, 0.93);
            this.pen.circle(x - 270, 480 - y, 3.5);
            this.fill('#fffacb', 0.97);
        }
    }

    /** 剑脊、双刃、剑格、握柄和穗珠分别着色。 */
    private blade(x: number, y: number, angle: number, scale: number, opacity: number, gold: boolean): void {
        const dx = Math.cos(angle) * scale;
        const dy = Math.sin(angle) * scale;
        const metal = gold ? '#ffc349' : '#45ffde';
        this.move(x - dx * 22, y - dy * 22);
        this.line(x + dx * 34, y + dy * 34);
        this.stroke(metal, scale * 15, 0.19 * opacity);
        this.move(x + dx * 38, y + dy * 38);
        this.line(x + dx * 21 - dy * 4, y + dy * 21 + dx * 4);
        this.line(x - dx * 21 - dy * 3, y - dy * 21 + dx * 3);
        this.line(x - dx * 21 + dy * 4, y - dy * 21 - dx * 4);
        this.line(x + dx * 20 + dy * 4, y + dy * 20 - dx * 4);
        this.pen.close();
        this.fill(metal, opacity);
        this.move(x + dx * 37, y + dy * 37);
        this.line(x - dx * 22, y - dy * 22);
        this.line(x - dx * 21 + dy * 3.7, y - dy * 21 - dx * 3.7);
        this.pen.close();
        this.fill('#ffffea', opacity);
        this.move(x - dx * 20, y - dy * 20);
        this.line(x - dx * 39, y - dy * 39);
        this.stroke('#183d3c', 4 * scale, opacity);
        this.move(x - dx * 16 + dy * 12, y - dy * 16 - dx * 12);
        this.line(x - dx * 22, y - dy * 22);
        this.line(x - dx * 16 - dy * 12, y - dy * 16 + dx * 12);
        this.stroke('#ffd681', 3.8 * scale, opacity);
        this.pen.circle(x - dx * 38 - 270, 480 - y + dy * 38, 3 * scale);
        this.fill('#ffcc71', opacity);
        this.pen.circle(x - dx * 22 - 270, 480 - y + dy * 22, 2.8 * scale);
        this.fill('#f4fff2', opacity);
    }

    /** 每柄剑按战斗层的飞行时间追踪敌人，击中后沿更高的弧线折返。 */
    private swords(now: number): void {
        for (let i = 0; i < this.battle.p.swords; i++) {
            const row = i >> 1;
            const side = i % 2 ? 1 : -1;
            const phase = now * 1.92 + i * 1.83;
            const x = 270 + side * (540 * rowX[row] + 4 * Math.sin(phase));
            const y = 480 - 960 * rowY[row] + 8 * Math.cos(phase * 1.13);
            const angle = Math.PI / 2 + side * (0.4 + 0.06 * Math.sin(phase));
            const scale = row ? 0.81 : 1;
            const flight = this.flights[i];
            if (!flight || now - flight.start > flight.duration + 0.32) {
                this.aura.glow(x, y, 105 * scale, 36 * scale, '#27ffd1', 0.34 + Math.sin(phase) * 0.07, -angle * 180 / Math.PI);
                this.blade(x, y, angle, scale, 1, false);
                continue;
            }
            const target = this.battle.project(flight.event.to);
            const elapsed = now - flight.start;
            const returning = elapsed >= flight.duration;
            const time = returning ? (elapsed - flight.duration) / 0.32 : elapsed / flight.duration;
            const progress = returning ? Math.pow(1 - time, 2.55) : time * (0.19 + 0.81 * time);
            const bend = returning ? 154 : 75;
            const veil = returning ? 0.72 * Math.min(1, (1 - time) * 4) : 1;
            let px = x;
            let py = y;
            let heading = angle;
            for (let j = 6; j >= 0; j--) {
                const u = Math.min(1, Math.max(0, progress + j * (returning ? 0.057 : -0.068)));
                const arc = 4 * u * (1 - u);
                const nextX = x + (target.x - x) * u + side * arc * 32;
                const nextY = y + (target.y - y) * u - bend * arc;
                if (j < 6 && (nextX !== px || nextY !== py)) {
                    heading = Math.atan2(nextY - py, nextX - px);
                    const weight = (6 - j) / 6;
                    this.move(px, py);
                    this.line(nextX, nextY);
                    this.stroke('#043e4d', weight * 14, 0.48 * weight * veil);
                    this.move(px, py);
                    this.line(nextX, nextY);
                    this.stroke('#39ffe2', weight * 8, 0.78 * weight * veil);
                    this.move(px, py);
                    this.line(nextX, nextY);
                    this.stroke('#dffff2', weight * 2.7, weight * veil);
                    if (j === 2 || j === 4) {
                        const length = (1 - u * 0.5) * 28 * scale;
                        const ax = Math.cos(heading) * length;
                        const ay = Math.sin(heading) * length;
                        this.brushMark(nextX - ay * 0.34, nextY + ax * 0.34, ax, ay, 5, '#7dffdf', weight * veil);
                        this.brushMark(nextX + ay * 0.43, nextY - ax * 0.43, ax * 0.7, ay * 0.7, 2, '#e0fff5', weight * veil);
                        this.glint(nextX + ay * 0.75, nextY - ax * 0.75, 6, heading, '#73ffed', weight * veil);
                    }
                }
                px = nextX;
                py = nextY;
            }
            if (returning && time > 0.6) {
                heading += Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading)) * (time - 0.6) / 0.4;
            }
            this.aura.glow(px, py, 115 * scale, 50 * scale, '#00ffd9', 0.69, -heading * 180 / Math.PI);
            this.blade(px, py, heading, scale * (1 - progress * 0.57), 1, false);
        }
    }

    /** 同一敌人的多弹命中共用一次爆点，优先呈现暴击，避免一轮齐射反复涂亮同一区域。 */
    private selectImpact(pulse: Pulse): void {
        const target = pulse.event.target;
        for (let i = 0; i < this.impacts.length; i++) {
            const prior = this.impacts[i];
            if (prior.event.target !== target) {
                continue;
            }
            if (pulse.event.crit && !prior.event.crit && prior.start - pulse.start < 0.14) {
                this.impacts[i] = pulse;
            }
            return;
        }
        if (this.impacts.length < 8) {
            this.impacts.push(pulse);
        }
    }

    /** 暴击在命中点炸开两道不闭合的金弧。只有最强的一次冲击绘制外围速度线。 */
    private halo(x: number, y: number, side: number, t: number): void {
        const a = 1 - t;
        const radius = 19 + 65 * (1 - a * a * a);
        const tilt = side * 0.26;
        this.aura.glow(x, y, 266, 160, '#ff3908', a);
        this.aura.glow(x, y, 270, 28, '#fff293', a, 24 * side);
        for (let j = 0; j < 2; j++) {
            const start = j * Math.PI + t * 1.45 + 0.3;
            for (let i = 0; i < 9; i++) {
                const angle = start + i * 0.236;
                const vx = side * Math.cos(angle);
                const vy = Math.sin(angle);
                const px = x + radius * vx;
                const py = y + radius * (0.69 * vy - tilt * vx);
                const dx = -vy * radius * 0.16 * side;
                const dy = vx * radius * 0.111 * side - tilt * dx;
                const size = 1 + (9 - i) * a;
                this.brushMark(px, py, dx * 1.12, dy * 1.12, size, '#b51f04', a * 0.95);
                this.brushMark(px, py - 1, dx, dy, size * 0.62, '#ffdb52', a);
                if (i === 0) {
                    this.glint(px, py, 13 * a, tilt, '#fffbd0', a);
                }
            }
        }
        if (this.speedLines || t > 0.55) {
            return;
        }
        this.speedLines = true;
        for (let i = 0; i < 16; i++) {
            const left = i % 2 === 0;
            const border = left ? -8 : 548;
            const base = 119 + 47 * i + 11 * Math.sin(i * 24);
            const k = (0.08 + 0.064 * Math.cos(i * 6.86)) * (1 - t / 0.55);
            const dx = (x - border) * k;
            const dy = (y - base) * k;
            this.brushMark(border + dx, base + dy, dx, dy, 5, '#4b1006', k * 2.8);
            this.brushMark(border + dx, base + dy - 2, dx, dy, 2.6, '#ffda63', k * 5);
        }
    }

    /** 飞白沿斩击方向错开。墨色压住浅景，朱砂与金线依次收窄。 */
    private slash(x: number, y: number, side: number, t: number): void {
        const cut = Math.min(1, 0.38 + t * 3.2);
        const alpha = 1 - t * t;
        this.halo(x, y, side, t);
        const dx = side * cut * 101;
        const dy = -cut * 53;
        this.aura.glow(x, y, 164, 84, '#ff7023', alpha * 0.85, side * 28);
        this.brushMark(x, y, dx, dy, 31 - t * 22, '#361321', alpha * 0.86);
        this.brushMark(x + side * 3, y + 1, dx * 1.12, dy * 1.12, 22 - t * 16, '#ff3712', alpha);
        this.brushMark(x, y - 2, dx, dy, 11 - t * 8, '#ffbd35', alpha);
        this.brushMark(x, y - 2, dx * 0.92, dy * 0.92, 4.6, '#fff8c3', alpha);
        this.brushMark(x - dx * 0.48, y - dy * 0.48 + 10, dx * 0.56, dy * 0.56, 3.5, '#ad1508', alpha);
        this.brushMark(x + dx * 0.51, y + dy * 0.51 - 8, dx * 0.32, dy * 0.32, 2.4, '#ffbd27', alpha);
        this.glint(x + dx * 0.78, y + dy * 0.78 - 2, 13 * alpha, 0.2, '#ffea72', alpha);
    }

    private sparks(event: BattleEffect, t: number): void {
        const point = this.battle.project(event.to);
        const x = point.x;
        const y = point.y;
        const crit = event.crit;
        const force = crit || event.dead;
        const count = force ? 10 : 6;
        const jade = event.magic && !crit;
        const color = jade ? '#73ffed' : '#ffc135';
        const ink = jade ? '#004343' : '#63200d';
        const burst = 1 - (1 - t) * (1 - t);
        const alpha = 1 - t;
        const seed = event.target.id * 1.73 + point.x * 0.02;
        if (crit) {
            this.slash(x, y, event.target.id % 2 ? 1 : -1, t);
        } else {
            const size = event.dead ? 115 : 76;
            this.aura.glow(x, y, size, size, color, 0.83 * alpha);
        }
        for (let i = 0; i < count; i++) {
            const angle = i * 2.4 + seed;
            const radius = (force ? 105 : 55) * (0.5 + (i % 4) * 0.17);
            const dx = Math.cos(angle);
            const dy = Math.sin(angle);
            const distance = 10 + radius * burst;
            const px = x + dx * distance;
            const py = y + dy * distance + 15 * t * t;
            const length = (7 + radius * 0.24) * alpha;
            if (i % 3 === 0) {
                this.brushMark(px, py, dx * length, dy * length, 4.2, ink, alpha);
                this.brushMark(px + 1, py - 1, dx * length, dy * length, 2.4, color, alpha);
            } else {
                this.brushMark(px, py, dx * length, dy * length, 3.3, i % 2 ? color : '#fff9df', alpha);
            }
        }
        const reach = (crit ? 61 : 29) * Math.max(0, 1 - t * 1.14);
        if (reach > 1) {
            const angle = -0.19 + t * 0.36;
            this.glint(x, y, reach + 3, angle, ink, alpha * 0.85);
            this.glint(x, y, reach, angle, color, alpha);
            this.glint(x, y, reach * 0.72, angle, '#fffdec', alpha);
            this.glint(x, y, reach * 0.42, angle + 0.78, '#fff9de', alpha);
        }
    }

    private coin(event: BattleEffect, t: number): void {
        const at = this.battle.project(event.to);
        const travel = Math.pow(Math.max(0, (t - 0.34) / 0.66), 2);
        const x = at.x + (417 - at.x) * travel - 270;
        const y = 480 - at.y - (45 - at.y) * travel + 119 * Math.sin(t * Math.PI);
        const width = Math.abs(Math.cos(t * 10)) * 0.75 + 0.25;
        this.pen.ellipse(x, y, 15 * width, 15);
        this.fill('#fff19e', 1);
        this.pen.ellipse(x, y, 12 * width, 12);
        this.fill('#f2a521', 1);
        this.pen.rect(x - width * 5, y - 5, width * 10, 10);
        this.fill('#7f3c0a', 1);
    }

    private leaves(now: number): void {
        for (let i = 0; i < 21; i++) {
            const phase = now + i * 1.37;
            const x = ((i * 199 + now * (18 + i % 5 * 5)) % 630) - 45 + 22 * Math.sin(phase);
            const y = ((i * 317 + now * (27 + i % 4 * 9)) % 990) - 18;
            const length = 3 + i % 5;
            const dx = length * Math.cos(phase);
            const dy = length * Math.sin(phase);
            const flip = Math.cos(phase * 2.5) * 0.38;
            this.move(x - dx, y - dy);
            this.line(x - dy * flip, y + dx * flip);
            this.line(x + dx, y + dy);
            this.line(x + dy * flip, y - dx * flip);
            this.pen.close();
            this.fill(i % 3 ? '#ff8a3b' : '#ffdd8a', 0.68);
        }
    }

    /** 油桶使用朱漆桶身、金箍和引火符，投影中心与可点击位置对齐。 */
    private barrel(foe: Foe, now: number): void {
        const center = this.battle.project(this.battle.focusPoint(foe));
        const x = center.x - 270;
        const y = 480 - center.y;
        const radius = Math.min(38, Math.max(12, 310 / (12 - foe.z)));
        this.pen.ellipse(x, y - radius * 1.24, radius * 1.34, radius * 0.31);
        this.fill('#171119', 0.5);
        this.pen.roundRect(x - radius, y - radius * 1.2, 2 * radius, 2.4 * radius, radius * 0.3);
        this.fill('#7d190d', 1);
        this.pen.rect(x - 0.63 * radius, y - radius * 1.11, radius * 0.92, 2.22 * radius);
        this.fill('#d74618', 0.8);
        this.pen.ellipse(x, y + radius * 1.03, radius * 0.95, radius * 0.32);
        this.fill('#6a3519', 1);
        this.pen.ellipse(x, y + radius * 1.03, radius * 0.95, radius * 0.32);
        this.stroke('#f7ba65', 2.3, 1);
        for (const side of [-1, 1]) {
            this.pen.rect(x - radius, y + side * radius * 0.78 - 1.5, radius * 2, 3);
            this.fill('#ffc65a', 1);
        }
        this.pen.moveTo(x, y + radius * 0.63);
        this.pen.lineTo(x - radius * 0.57, y);
        this.pen.lineTo(x, y - radius * 0.63);
        this.pen.lineTo(x + radius * 0.57, y);
        this.pen.close();
        this.fill('#ffe497', 1);
        this.pen.moveTo(x, y + radius * 0.3);
        this.pen.lineTo(x, y - radius * 0.08);
        this.stroke('#831b10', radius * 0.19, 1);
        this.pen.circle(x, y - radius * 0.31, radius * 0.1);
        this.fill('#831b10', 1);
        this.pen.circle(x, y + radius * 1.34, 3.6 + Math.sin(now * 11));
        this.fill('#ffdd63', 1);
    }

    /** 治疗源显示绿色脉冲线；死亡或中断后不保留残线。 */
    private healing(foe: Foe, now: number): void {
        const target = this.battle.foes.find(other =>
            other.id === foe.healingId && !other.dead
        );
        if (!target) {
            return;
        }
        const from = this.battle.project(this.battle.focusPoint(foe));
        const to = this.battle.project(this.battle.focusPoint(target));
        this.move(from.x, from.y);
        this.line(to.x, to.y);
        this.stroke('#72ff9b', 8, 0.36);
        this.move(from.x, from.y);
        this.line(to.x, to.y);
        this.stroke('#b6ffcb', 2, 0.87);
        const t = now * 1.8 % 1;
        this.pen.circle(from.x + (to.x - from.x) * t - 270, 480 - from.y - (to.y - from.y) * t, 4);
        this.fill('#e3ffbd', 1);
    }

    /** 受击血条、护盾碎片及失衡星标。首领的主血条和弱点由 HUD 接管。 */
    private indicators(foe: Foe, now: number): void {
        const point = this.battle.project({ x: foe.x, y: foe.top + 0.23, z: foe.z });
        const x = point.x - 270;
        const y = 480 - point.y;
        if (!foe.boss && (foe.hit > 0 || foe.shield > 0 || foe.rank === 'elite')) {
            this.pen.rect(x - 30, y - 3, 60, 7);
            this.fill('#201e21', 0.88);
            this.pen.rect(x - 29, y - 2, 58 * foe.hp / foe.maxHp, 5);
            this.fill(foe.rank === 'elite' ? '#ffb545' : '#ff7746', 1);
            if (foe.shield > 0) {
                this.pen.rect(x - 29, y + 5, 58 * foe.shield / foe.maxShield, 3);
                this.fill('#8beaff', 1);
            }
        }
        if (foe.stun > 0) {
            for (let i = 0; i < 3; i++) {
                const angle = now * 4 + i * tau / 3;
                this.pen.circle(x + 18 * Math.cos(angle), y + 17 + 7 * Math.sin(angle), 3.3);
                this.fill('#ffdf5e', 0.95);
            }
        }
        if (foe.shieldBreak > 0) {
            const center = this.battle.project(this.battle.focusPoint(foe));
            const t = 1 - foe.shieldBreak / 0.45;
            for (let i = 0; i < 9; i++) {
                const angle = i * tau / 9;
                const px = center.x + Math.cos(angle) * (18 + 58 * t);
                const py = center.y + Math.sin(angle) * (21 + 54 * t) + 39 * t * t;
                this.move(px, py);
                this.line(px + 8 * Math.cos(angle), py + 12 * Math.sin(angle));
                this.line(px + 7, py + 6);
                this.pen.close();
                this.fill('#b3f9ff', 1 - t);
            }
        }
    }

    /** 敌方状态和墙体受击反馈都跟随战斗时钟，不额外显示弱点倒计时。 */
    private warnings(now: number): void {
        const player = this.battle.p;
        let danger = false;
        for (const foe of this.battle.foes) {
            if (foe.dead) {
                continue;
            }
            if (foe.rank === 'barrel') {
                this.barrel(foe, now);
                continue;
            }
            if (foe.healingId !== null && !foe.stun) {
                this.healing(foe, now);
            }
            if (foe.hit || foe.shield || foe.stun || foe.shieldBreak || foe.rank === 'elite') {
                this.indicators(foe, now);
            }
            if (foe.weakTime > 0 && foe.weakHp > 0) {
                danger = true;
            }
        }
        const shield = player.guard > 0;
        const hurt = Math.max(0, this.hurtUntil - now) / 0.37;
        const pulse = 0.65 + Math.sin(now * 8) * 0.28;
        const red = hurt > 0 || danger || player.hp < player.maxHp / 4;
        if (shield || red || player.rain > 0) {
            let shade = '#ffb425';
            let opacity = 0.55;
            if (shield) {
                shade = '#28ffe4';
            } else if (red) {
                shade = '#eb2009';
                opacity = Math.max(hurt, pulse * (danger ? 1 : 0.56));
                if (hurt > 0) {
                    this.pen.rect(-270, -480, 540, 960);
                    this.fill(shade, hurt * 0.22);
                }
            }
            for (let i = 0; i < 9; i++) {
                const inset = 6 * i;
                this.pen.rect(-270 + inset, -480 + inset, 540 - inset * 2, 960 - inset * 2);
                this.stroke(shade, 12, opacity * (9 - i) / 35);
            }
        }
        if (shield) {
            const alpha = Math.min(1, player.guard * 3);
            for (const side of [-1, 1]) {
                const center = side > 0 ? 0 : Math.PI;
                this.pen.arc(0, 9, 259, center - 0.68, center + 0.68, true);
                this.stroke('#90ffe3', 2, alpha);
                for (let i = -6; i <= 6; i++) {
                    const angle = i * 0.1;
                    const x = 270 + side * 250 * Math.cos(angle);
                    const y = 471 + 250 * Math.sin(angle);
                    this.move(x, y - 4);
                    this.line(x + 4, y);
                    this.line(x, y + 4);
                    this.line(x - 4, y);
                    this.pen.close();
                    this.stroke('#c1fffa', 1.5, alpha * 0.83);
                }
            }
        }
    }

    /** 使用战斗时间而非墙钟推进特效，聚宝阁与暂停界面不会消耗动画。 */
    update(_dt: number): void {
        const now = this.battle.clock;
        if (this.lastTime === now) {
            return;
        }
        this.lastTime = now;
        this.aura.begin();
        this.speedLines = false;
        this.impacts.length = 0;
        this.pen.clear();
        this.leaves(now);
        this.warnings(now);
        this.shots();
        for (let i = this.pulses.length - 1; i >= 0; i--) {
            const pulse = this.pulses[i];
            const t = (now - pulse.start) / pulse.duration;
            if (t >= 1) {
                this.pulses.splice(i, 1);
                continue;
            }
            const event = pulse.event;
            switch (event.kind) {
                case 'ring':
                    this.ring(event, t);
                    break;
                case 'hit':
                    this.selectImpact(pulse);
                    break;
                case 'beam':
                    this.beam(event, t);
                    break;
                case 'coin':
                    this.coin(event, t);
                    break;
            }
        }
        for (const impact of this.impacts) {
            this.sparks(impact.event, (now - impact.start) / impact.duration);
        }
        this.swords(now);
        this.updateText(now);
        this.aura.end();
    }
}
