import { Color, Graphics, Node, UIOpacity } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { AuraLayer } from './AuraLayer';
import { HallUI } from './HallUI';

interface Trail {
    start: number;
    x: number;
    toX: number;
    toY: number;
    tone: string;
    rare: boolean;
    phase: number;
}

/** 入库反馈只接收屏幕坐标、颜色和连落数。轨迹消失与否不影响到账。 */
export class CoinSurge {
    private readonly light: AuraLayer;
    private readonly ink: Graphics;
    private readonly tint = new Color();
    private readonly traces: Trail[] = [];
    private readonly combo: Node;
    private readonly strength: UIOpacity;
    private readonly value: BaseLabel;
    private readonly countShadow: BaseLabel;
    private lastBeat = -90;
    private lastStreak = 0;
    private opening = -90;
    private slot = 0;

    constructor(parent: Node, ui: HallUI) {
        this.light = new AuraLayer(parent, 26);
        this.ink = ui.node(parent, '落金', 270, 480, 540, 960).addComponent(Graphics);
        for (let i = 0; i < 10; i++) {
            this.traces.push({ start: -100, x: 0, toX: 0, toY: 0, tone: '', rare: false, phase: i * 2.4 });
        }
        this.combo = ui.node(parent, '连落金印', 270, 604, 200, 62);
        this.strength = this.combo.addComponent(UIOpacity);
        this.combo.angle = 5;
        const name = ui.readout(this.combo, '连落', 65, 34, 76, 33, '#fff7c2');
        name.setText('连落');
        name.outlineColor = new Color(60, 17, 5);
        name.outlineWidth = 3;
        this.countShadow = ui.readout(this.combo, '连落投影', 132, 35, 94, 49, '#dc5615', 'number');
        this.countShadow.outlineColor = new Color(53, 10, 9);
        this.countShadow.outlineWidth = 4;
        this.value = ui.readout(this.combo, '连落计数', 132, 31, 94, 49, '#ffea83', 'number');
        this.value.outlineColor = new Color(94, 25, 3);
        this.value.outlineWidth = 2;
        this.combo.active = false;
    }

    clear(): void {
        this.ink.clear();
        this.light.clear();
        this.combo.active = false;
        this.lastStreak = 0;
        this.lastBeat = -90;
        for (const trace of this.traces) {
            trace.start = -100;
        }
    }

    collect(tick: number, x: number, tone: string, rare: boolean, count: number, target?: { x: number; y: number }): void {
        const trace = this.traces[this.slot];
        this.slot = (this.slot + 1) % this.traces.length;
        trace.x = x;
        trace.toX = target?.x ?? x;
        trace.toY = target?.y ?? 562;
        trace.start = tick;
        trace.rare = rare;
        trace.tone = tone;
        if (this.lastStreak < 2 || count < 2) {
            this.opening = tick;
        }
        this.lastStreak = count;
        this.lastBeat = tick;
        if (count > 1) {
            this.value.setText(String(count));
            this.countShadow.setText(String(count));
            this.value.color = this.color(count >= 8 ? '#ffffbd' : '#ffda68', 1);
        }
    }

    private color(hex: string, a: number): Color {
        this.tint.fromHEX(hex);
        this.tint.a = Math.min(255, Math.round(Math.max(0, a) * 255));
        return this.tint;
    }

    /** 带尖头的长短笔触，一端收束，保留硬朗的金边。 */
    private stroke(x: number, y: number, dx: number, dy: number, width: number, hex: string, a: number): void {
        const g = this.ink;
        const k = width / Math.max(1, Math.hypot(dx, dy));
        const nx = -dy * k;
        const ny = dx * k;
        x -= 270;
        y = 480 - y;
        g.moveTo(x, y);
        g.lineTo(x + dx * 0.66 + nx, y - dy * 0.66 - ny);
        g.lineTo(x + dx, y - dy);
        g.lineTo(x + dx * 0.66 - nx, y - dy * 0.66 + ny);
        g.close();
        g.fillColor = this.color(hex, a);
        g.fill();
    }

    private star(x: number, y: number, r: number, hex: string, a: number): void {
        const g = this.ink;
        x -= 270;
        y = 480 - y;
        g.moveTo(x, y + r);
        for (let i = 1; i < 8; i++) {
            const d = i % 2 ? 0.23 * r : r;
            g.lineTo(x + Math.sin(i * Math.PI / 4) * d * 0.77, y + Math.cos(i * Math.PI / 4) * d);
        }
        g.close();
        g.fillColor = this.color(hex, a);
        g.fill();
    }

    private burst(t: Trail, age: number): void {
        const g = this.ink;
        const time = age / 27;
        const power = t.rare ? 1.4 : 1;
        const alpha = 1 - time;
        const size = (1 + time) * power;
        const r = (11 + 43 * (1 - alpha * alpha)) * power;
        const x = t.x;
        this.light.glow(x, 563, 165 * size, 94 * size, t.tone, 0.9 * alpha * alpha);
        this.light.glow(x, 562, 210 * size, 16, '#fff9b9', alpha * alpha);
        g.ellipse(x - 270, -83, r, r * 0.29);
        g.lineWidth = 1 + 2.6 * alpha;
        g.strokeColor = this.color(t.tone, alpha * 0.95);
        g.stroke();
        this.star(x, 562 - time * 13, 28 * alpha * power, '#ffffdd', alpha);
        // 从落袋点向外溅出，先快后慢，末段受重力回落。
        const pieces = t.rare ? 14 : 9;
        for (let i = 0; i < pieces; i++) {
            const angle = Math.PI * (i + 0.45) / pieces;
            const speed = 71 + 33 * Math.sin(t.phase + 2.38 * i);
            const vx = Math.cos(angle) * speed * power;
            const vy = -Math.sin(angle) * (speed + 58) * power;
            const px = x + vx * time;
            const py = 563 + vy * time + 79 * time * time;
            const a = alpha * (0.75 + 0.24 * Math.cos(15 * time + i));
            if (i % 3) {
                this.stroke(px, py, vx * 0.18 * alpha, (vy + 158 * time) * 0.18 * alpha, 2.2 * alpha, t.tone, alpha);
            } else {
                this.star(px, py, (4 + i % 5) * power, '#fff6b3', a + alpha * 0.2);
            }
        }
    }

    /** 短金线沿机台两侧弧形回卷，终点为对应收益条靠台面的一端。 */
    private tail(t: Trail, age: number): void {
        const side = t.toX < 270 ? -1 : 1;
        const end = t.toX - 72 * side;
        const mid = 270 + side * 335;
        const n = Math.min(1, age / 25);
        const head = n * n * (3 - 2 * n);
        const a = Math.min(1, (32 - age) / 8);
        const g = this.ink;
        let x = t.x;
        let y = 561;
        for (let i = 0; i <= 9; i++) {
            const v = Math.max(0, head - (9 - i) * 0.031 * a);
            const q = 1 - v;
            const lastX = x;
            const lastY = y;
            x = q * q * t.x + 2 * q * v * mid + v * v * end;
            y = q * q * 561 + 2 * q * v * (472 + 24 * Math.sin(t.phase)) + v * v * t.toY;
            if (i && v > 0) {
                g.moveTo(lastX - 270, 480 - lastY);
                g.lineTo(x - 270, 480 - y);
                g.strokeColor = this.color(t.tone, i / 10 * a);
                g.lineWidth = 0.6 + i * 0.55;
                g.stroke();
                if (i >= 5) {
                    g.moveTo(lastX - 270, 480 - lastY);
                    g.lineTo(x - 270, 480 - y);
                    g.strokeColor = this.color('#fffbd2', a * (i - 4) / 5);
                    g.lineWidth = 1.8;
                    g.stroke();
                }
            }
        }
        this.light.glow(x, y, 82, 82, t.tone, a);
        this.star(x, y, 10 * a, '#fffbe6', a);
        if (n >= 0.94) {
            this.light.glow(x, y, 160, 33, '#ffe78f', a);
        }
    }

    private seal(tick: number): void {
        const age = tick - this.lastBeat;
        this.combo.active = this.lastStreak >= 2 && age < 48;
        if (!this.combo.active) {
            return;
        }
        const big = this.lastStreak >= 8;
        const a = Math.min(1, (48 - age) / 12);
        const bounce = Math.sin(Math.PI * Math.min(1, age / 11));
        const snap = Math.pow(1 - Math.min(1, (tick - this.opening) / 10), 3);
        const x = 270 + snap * 28;
        const y = 604 - (1 - a) * 7;
        this.combo.setPosition(x - 270, 480 - y);
        this.strength.opacity = Math.round(a * 255);
        const scale = 0.95 + 0.16 * bounce + 0.35 * snap;
        this.value.node.setScale(scale, scale, 1);
        this.countShadow.node.setScale(scale, scale, 1);
        this.light.glow(x, y, 344, 78, big ? '#ff5313' : '#f59817', a * 0.66);
        this.stroke(x - 120, y + 12, 217, -22, 32, '#1f0909', a * 0.94);
        this.stroke(x + 108, y - 7, -204, 14, 24, '#43100c', a);
        this.stroke(x - 108, y + 17, 210, -29, 20, big ? '#d5390a' : '#9b310d', a);
        this.stroke(x - 77, y + 28, 194, -23, 2.8, '#ff962a', a);
        this.stroke(x - 81, y + 26, 163, -17, 1.4, '#fff7a4', a);
        this.stroke(x + 85, y - 31, -200, 29, 1.9, '#ffc551', a);
        for (let i = 0; i < 9; i++) {
            const t = (i * 0.39 + (tick - this.opening) / 35) % 1;
            const side = i % 2 ? -1 : 1;
            const px = x + side * (70 + 64 * t);
            const py = y + 21 * Math.sin(i * 1.86) - t * 26;
            this.star(px, py, (big ? 6 : 4) * (1 - t), '#ffeb93', a * (1 - t));
        }
        this.star(x + 64 + 4 * bounce, y - 24, 8 + bounce * 9, '#fffad2', a);
    }

    draw(tick: number, winAge: number, winX: number, winTone: string): void {
        this.ink.clear();
        this.light.begin();
        for (const trace of this.traces) {
            const age = tick - trace.start;
            if (age < 0 || age > 36) {
                continue;
            }
            if (age < 27) {
                this.burst(trace, age);
            }
            if (age >= 4 && trace.toY < 490) {
                this.tail(trace, age - 4);
            }
        }
        if (winAge >= 0 && winAge < 32) {
            const t = winAge / 32;
            const a = (1 - t) * (1 - t);
            this.light.glow(winX, 217, 152, 153, winTone, a);
            this.light.glow(winX, 222, 314, 18, '#fffbd1', a);
            this.star(winX, 220 + t * 31, 24 * a, '#fffbed', a);
        }
        this.seal(tick);
        this.light.end();
    }
}
