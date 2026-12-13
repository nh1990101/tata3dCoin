import { Color, Node } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import type { TableNotice } from './CoinTable';
import { FadingPlate, HallUI } from './HallUI';

/** 两列留出中间落币带。首行与出币口错开，最下行在币堆上沿。 */
const centers = [235, 301, 367];
const gold = '#ffdf83';
const ink: Record<string, string> = {
    '钻石': '#89faff',
    '军械': '#ffcf94',
    '研究': '#93ffce',
    '强化材料': '#93ffce',
    '装备': '#ebc1ff',
    '稀有装备': '#ebc1ff',
    '武器': '#ffa89c',
    '稀有武器': '#ffa89c'
};

class ReceiptLine {
    private readonly alpha: FadingPlate;
    private readonly caption: BaseLabel;
    private readonly number: BaseLabel;
    private age = 0;
    private total = 0;
    private quality = 0;
    private punch = 1;
    elapsed = 0;
    key = '';

    constructor(ui: HallUI, parent: Node, readonly x: number, readonly y: number) {
        const side = x < 270 ? 1 : -1;
        this.alpha = ui.fadingBox(parent, x, y, 166, 42, '#071b24ec', '#dfa757be', 8, side);
        const node = this.alpha.node;
        const offset = side * -3;
        this.caption = ui.caption(node, '', 44 + offset, 21, 138, 42, '#fff5d9');
        this.caption.isBold = true;
        this.caption.node.setScale(0.5, 0.5, 1);
        this.number = ui.readout(node, '本次累计', 115 + offset, 21, 76, 30, gold, 'number');
        node.active = false;
    }

    clear(): void {
        this.alpha.node.active = false;
        this.key = '';
    }

    add(key: string, amount: number, quality: number): void {
        const fresh = this.key !== key || this.elapsed >= 0.7;
        if (fresh) {
            this.age = 0;
            this.total = 0;
            this.quality = 0;
            this.key = key;
            this.caption.setText(key);
            this.alpha.node.active = true;
        }
        this.elapsed = 0;
        this.total += amount;
        this.quality = Math.max(quality, this.quality);
        let tone = ink[key] || gold;
        if (this.quality >= 4) {
            tone = this.quality === 4 ? '#e4b4ff' : '#ff9c8d';
        }
        this.number.color = new Color().fromHEX(tone);
        this.number.setText('+' + this.total);
        // 高密度连落只更新数字，避免整条反复跳动。
        if (fresh || this.punch >= 0.21) {
            this.punch = 0;
        }
    }

    update(dt: number): void {
        if (!this.key) {
            return;
        }
        this.elapsed += dt;
        if (this.elapsed >= 1.36) {
            this.clear();
            return;
        }
        this.age += dt;
        this.punch += dt;
        const rise = Math.pow(1 - Math.min(1, this.age / 0.21), 3);
        const fade = Math.max(0, (this.elapsed - 1.02) / 0.34);
        const lift = fade * fade;
        const alpha = Math.min(1, this.age / 0.09) * (1 - lift);
        this.alpha.opacity = Math.round(255 * alpha);
        this.alpha.node.setPosition(this.x - 270, 480 - this.y - 15 * rise + 11 * lift);
        const scale = 1 + 0.115 * Math.sin(Math.PI * Math.min(1, this.punch / 0.21));
        this.number.node.setScale(scale, scale, 1);
    }
}

/** 只读入库通知，原样消费已结算的各项数值。与发奖、历史记录和存档无关。 */
export class ReceiptFloats {
    private readonly lines: ReceiptLine[] = [];

    constructor(ui: HallUI, parent: Node) {
        for (const y of centers) {
            this.lines.push(new ReceiptLine(ui, parent, 107, y), new ReceiptLine(ui, parent, 433, y));
        }
    }

    show(event: TableNotice): ReceiptLine | undefined {
        let first: ReceiptLine | undefined;
        // 复合回执例如“铜战币 · 经验 +10  军械 +1 · 研究 +2”，仅拆分显示。
        const parts = /([^\s·+]+)\s*\+(\d+)/g;
        let match: RegExpExecArray | null;
        while ((match = parts.exec(event.title)) !== null) {
            const key = match[1];
            const quality = key === '经验' ? event.entity?.quality || 0 : 0;
            const slot = this.lines.find(line => line.key === key) || this.available(event.x);
            slot.add(key, Number(match[2]), quality);
            first = first || slot;
        }
        return first;
    }

    private available(x: number): ReceiptLine {
        let oldest = this.lines[0];
        const side = x > 0 ? 1 : 0;
        for (let i = 0; i < this.lines.length; i++) {
            const line = this.lines[i ^ side];
            if (!line.key) {
                return line;
            }
            if (line.elapsed > oldest.elapsed) {
                oldest = line;
            }
        }
        return oldest;
    }

    clear(): void {
        for (const line of this.lines) {
            line.clear();
        }
    }

    update(dt: number): void {
        for (const line of this.lines) {
            line.update(dt);
        }
    }
}
