import { Color, Graphics, Node, UITransform } from 'cc';

/** 用层峦和鎏金细线填满超长屏与横向预览的余白，保留所有设备的同一视野。 */
export class PassBorder {
    private readonly pen: Graphics;

    constructor(root: Node) {
        const node = new Node('远山');
        node.layer = root.layer;
        root.addChild(node);
        node.addComponent(UITransform);
        this.pen = node.addComponent(Graphics);
    }

    /** 只在尺寸改变时绘制。 */
    resize(width: number, height: number): void {
        const g = this.pen;
        g.clear();
        g.node.getComponent(UITransform)!.setContentSize(width, height);
        if (height > 961) {
            const extra = (height - 960) / 2;
            this.mountains(-270, 479.5, 540, extra + 1, 2);
            this.mountains(-270, -height / 2, 540, extra + 1, 7);
            this.seam(-270, 480, 540, 0);
            this.seam(-270, -480, 540, 0);
        } else if (width > 541) {
            const extra = (width - 540) / 2;
            this.mountains(-width / 2, -480, extra + 1, 960, 3);
            this.mountains(269.5, -480, extra + 1, 960, 9);
            this.seam(-270, -480, 0, 960);
            this.seam(270, -480, 0, 960);
        }
    }

    private mountains(x: number, y: number, w: number, h: number, seed: number): void {
        const g = this.pen;
        for (let i = 0; i < 40; i++) {
            const haze = Math.round(43 * Math.pow(Math.sin(i / 40 * Math.PI), 1.5));
            g.fillColor = new Color(5 + haze * 0.4, 21 + haze, 29 + haze, 255);
            g.rect(x, y + i * h / 40, w, h / 40 + 0.7);
            g.fill();
        }
        const layers = ['#163940', '#102f36', '#0b242b', '#061a21'];
        for (let i = 0; i < layers.length; i++) {
            g.moveTo(x, y);
            for (let n = 0; n <= 132; n++) {
                const t = n / 132;
                const a = 11 * t + seed + 5 * i;
                const ridge = Math.sin(a) * 0.09 + Math.sin(a * 2.81) * 0.052 + Math.sin(a * 6.2) * 0.024 + Math.sin(a * 29) * 0.014;
                g.lineTo(x + w * t, y + h * (0.57 - 0.12 * i + ridge));
            }
            g.lineTo(x + w, y);
            g.close();
            g.fillColor = new Color().fromHEX(layers[i]);
            g.fill();
        }
        g.fillColor = new Color(244, 210, 144, 97);
        for (let i = 1; i < 46; i++) {
            const px = x + w * ((i * 0.61803 + seed) % 1);
            const py = y + h * (0.4 + 0.58 * ((i * 0.7523 + seed * 0.17) % 1));
            g.circle(px, py, i % 3 === 0 ? 1.1 : 0.55);
            g.fill();
        }
    }

    private seam(x: number, y: number, w: number, h: number): void {
        const g = this.pen;
        g.strokeColor = new Color(234, 188, 109, 137);
        g.lineWidth = 1.4;
        g.moveTo(x, y);
        g.lineTo(x + w, y + h);
        g.stroke();
        g.fillColor = new Color(231, 190, 121, 245);
        for (const p of [0.075, 0.925]) {
            const px = x + w * p;
            const py = y + h * p;
            g.moveTo(px - 4, py);
            g.lineTo(px, py + 4);
            g.lineTo(px + 4, py);
            g.lineTo(px, py - 4);
            g.close();
            g.fill();
        }
    }
}
