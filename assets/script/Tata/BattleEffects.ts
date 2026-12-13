import { Color, Font, Graphics, Label, Node, UITransform } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import type { Battle, BattleEffect } from './Battle';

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
    start: number;
    at: Pixel;
    id: number;
    amount: number;
    crit: boolean;
}

const tau = Math.PI * 2;
const rowX = [0.341, 0.223, 0.412];
const rowY = [0.159, 0.219, 0.246];

/** 战斗特效使用和准星相同的逻辑坐标，随战斗时钟冻结。 */
export class BattleEffects {
    private readonly pen: Graphics;
    private readonly pulses: Pulse[] = [];
    private readonly flights: Pulse[] = [];
    private readonly labels: DamageText[] = [];
    private readonly tint = new Color();
    private readonly receive = this.enqueue.bind(this);
    private hurtUntil = 0;
    private lastTime = -1;

    constructor(parent: Node, private readonly battle: Battle, private readonly muzzle: Pixel, private readonly brush: Font) {
        const layer = new Node('灵光与剑阵');
        layer.layer = parent.layer;
        layer.addComponent(UITransform).setContentSize(540, 960);
        parent.addChild(layer);
        this.pen = layer.addComponent(Graphics);
        battle.onEffect = this.receive;
    }

    /** 新局清空未完成的轨迹和数字，保留已分配的节点。 */
    reset(): void {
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

    /** 伤害数字优先复用同一敌人刚产生的读数，限制密集爆破时的节点数。 */
    private damage(event: BattleEffect): void {
        const now = this.battle.clock;
        const id = event.target.id;
        let free: DamageText = null;
        let oldest = this.labels[0];
        for (const text of this.labels) {
            if (!text.label.node.active) {
                free = text;
            } else if (text.id === id && now - text.start < 0.1) {
                text.amount += event.value;
                text.crit = text.crit || event.crit;
                text.label.setText(String(text.amount));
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
            label.fontSize = 32;
            label.lineHeight = 39;
            label.enableOutline = true;
            label.outlineColor = new Color(42, 17, 5, 220);
            label.outlineWidth = 2;
            free = { label, start: now, at: { x: 0, y: 0 }, id, amount: 0, crit: false };
            this.labels.push(free);
        }
        free.at = this.battle.project(event.to);
        free.at.x = Math.max(35, Math.min(505, free.at.x + (id % 2 ? 32 : -32)));
        free.at.y -= 29;
        for (const other of this.labels) {
            if (other !== free && other.label.node.active && Math.abs(other.at.x - free.at.x) < 57 && Math.abs(other.at.y - (now - other.start) * 82 - free.at.y) < 29) {
                free.at.y -= 30;
            }
        }
        free.amount = event.value;
        free.start = now;
        free.id = id;
        free.crit = event.crit;
        free.label.node.active = true;
        free.label.color = this.color(event.magic ? '#bcfff5' : '#fffce1');
        free.label.setText(String(free.amount));
    }

    private updateText(now: number): void {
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
            const size = (text.crit ? 1.1 : 0.79) * (1 + Math.max(0, 0.3 - age * 2));
            node.setScale(size, size, 1);
            node.setPosition(text.at.x - 270, 480 - text.at.y + age * 82);
            const tint = text.crit ? this.color('#ffdc57') : this.tint.set(text.label.color);
            tint.a = Math.round(Math.min(1, (0.71 - age) * 3.25) * 255);
            text.label.color = tint;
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
        const from = event.from ? this.battle.project(event.from) : this.muzzle;
        const to = this.battle.project(event.to);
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
                this.blade(x, y, angle, scale, 1, false);
                continue;
            }
            const target = this.battle.project(flight.event.to);
            const elapsed = now - flight.start;
            const returning = elapsed >= flight.duration;
            const time = returning ? (elapsed - flight.duration) / 0.32 : elapsed / flight.duration;
            const progress = returning ? Math.pow(1 - time, 2.55) : time * (0.19 + 0.81 * time);
            const bend = returning ? 154 : 75;
            let px = x;
            let py = y;
            let heading = angle;
            for (let j = 6; j >= 0; j--) {
                const u = Math.min(1, Math.max(0, progress + j * (returning ? 0.057 : -0.068)));
                const arc = 4 * u * (1 - u);
                const nextX = x + (target.x - x) * u + side * arc * 32;
                const nextY = y + (target.y - y) * u - bend * arc;
                if (j < 6 && (nextX !== px || nextY !== py)) {
                    this.move(px, py);
                    this.line(nextX, nextY);
                    this.stroke('#4dffde', 11 - j * 1.6, 0.6 - j * 0.09);
                    heading = Math.atan2(nextY - py, nextX - px);
                }
                px = nextX;
                py = nextY;
            }
            if (returning && time > 0.6) {
                heading += Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading)) * (time - 0.6) / 0.4;
            }
            this.blade(px, py, heading, scale * (1 - progress * 0.57), 1, false);
        }
    }

    private sparks(event: BattleEffect, t: number): void {
        const point = this.battle.project(event.to);
        const count = event.dead ? 12 : 6;
        const color = event.magic ? '#82ffe0' : '#ffca55';
        for (let i = 0; i < count; i++) {
            const angle = i * 2.4 + point.x;
            const radius = (event.dead ? 82 : 45) * (0.45 + (i % 4) * 0.2);
            const dx = Math.cos(angle) * radius;
            const dy = Math.sin(angle) * radius;
            const x = point.x + dx * t;
            const y = point.y + dy * t + 29 * t * t;
            this.move(x - dx * 0.18, y - dy * 0.18);
            this.line(x, y);
            this.stroke(i % 2 ? color : '#fff9dd', 2.4, 1 - t);
        }
        this.pen.circle(point.x - 270, 480 - point.y, 2 + (1 - t) * 13);
        this.fill(color, (1 - t) * 0.63);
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

    /** 敌人受击后短暂显示血条，鬼王天火蓄力以红圈倒计时。 */
    private warnings(now: number): void {
        const player = this.battle.p;
        let danger = false;
        for (const foe of this.battle.foes) {
            if (foe.dead) {
                continue;
            }
            if (!foe.boss && foe.hit > 0) {
                const point = this.battle.project({ x: foe.x, y: foe.top + 0.33, z: foe.z });
                this.pen.rect(point.x - 299, 474 - point.y, 58, 6);
                this.fill('#201e21', 0.88);
                this.pen.rect(point.x - 298, 475 - point.y, 56 * foe.hp / foe.maxHp, 4);
                this.fill('#ff7746', 1);
            }
            if (foe.curse !== null) {
                danger = true;
                this.pen.arc(0, 0, 150 + 80 * foe.curse, 0, tau, true);
                this.stroke('#ff5622', 3, 0.76);
                this.pen.arc(0, 0, 145, Math.PI / 2, Math.PI / 2 + tau * foe.curse / 1.25, true);
                this.stroke('#ff9b45', 5, 0.92);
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
        this.pen.clear();
        this.leaves(now);
        this.warnings(now);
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
                    this.sparks(event, t);
                    break;
                case 'beam':
                    this.beam(event, t);
                    break;
                case 'coin':
                    this.coin(event, t);
                    break;
            }
        }
        this.swords(now);
        this.updateText(now);
    }
}
