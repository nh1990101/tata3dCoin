import { Button, Color, Font, Graphics, HorizontalTextAlignment, Node, Sprite, SpriteFrame, UIOpacity } from 'cc';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import { HudElements } from './HudElements';

export interface FadingPlate {
    readonly node: Node;
    opacity: number;
}

/** 局外各页沿用原有组件，纯展示文本不会吃掉按钮点击。 */
export class HallUI extends HudElements {
    private readonly keys = new WeakMap<Node, string>();

    constructor(private readonly images: (id: string) => SpriteFrame, font: Font, private readonly onAction: (action: string) => void) {
        super(images, font);
    }

    box(root: Node, x: number, y: number, w: number, h: number, fill = '#081f28ed', edge = '#bb9658', cut = 9): Graphics {
        const g = this.node(root, '纹板', x, y, w, h).addComponent(Graphics);
        HallUI.paintBox(g, w, h, new Color().fromHEX(fill), new Color().fromHEX(edge), cut);
        return g;
    }

    /** Graphics 的顶点颜色独立于文字的透明度，淡入淡出时同步更新底板和边线。 */
    fadingBox(root: Node, x: number, y: number, w: number, h: number, fill: string, edge: string, cut = 9, side = 0): FadingPlate {
        const node = this.node(root, '提示', x, y, w, h);
        const alpha = node.addComponent(UIOpacity);
        const g = this.node(node, '底纹', w / 2, h / 2, w, h).addComponent(Graphics);
        const base = new Color().fromHEX(fill);
        const line = new Color().fromHEX(edge);
        const baseAlpha = base.a;
        const lineAlpha = line.a;
        const gem = new Color(255, 214, 134);
        let previous = -1;
        return {
            node,
            set opacity(value: number) {
                if (value === previous) {
                    return;
                }
                previous = value;
                alpha.opacity = value;
                base.a = Math.round(baseAlpha * value / 255);
                line.a = Math.round(lineAlpha * value / 255);
                g.clear();
                HallUI.paintBox(g, w, h, base, line, cut);
                if (side) {
                    gem.a = value;
                    g.fillColor = gem;
                    const tip = side * (w / 2 - 11);
                    g.moveTo(tip, 7);
                    g.lineTo(tip + 3, 0);
                    g.lineTo(tip, -7);
                    g.lineTo(tip - 3, 0);
                    g.close();
                    g.fill();
                }
            },
            get opacity(): number {
                return alpha.opacity;
            }
        };
    }

    private static paintBox(g: Graphics, w: number, h: number, fill: Color, edge: Color, cut: number): void {
        const a = w / 2;
        const b = h / 2;
        cut = Math.min(a, b, cut);
        g.moveTo(-a + cut, -b);
        g.lineTo(a - cut, -b);
        g.lineTo(a, -b + cut);
        g.lineTo(a, b - cut);
        g.lineTo(a - cut, b);
        g.lineTo(-a + cut, b);
        g.lineTo(-a, b - cut);
        g.lineTo(-a, -b + cut);
        g.close();
        g.fillColor = fill;
        g.fill();
        g.strokeColor = edge;
        g.lineWidth = 1.35;
        g.stroke();
    }

    caption(root: Node, text: string, x: number, y: number, w: number, size = 20, color = '#fff1c6', brush = false, alignment = HorizontalTextAlignment.CENTER): BaseLabel {
        const label = this.label(root, text || '数值', x, y, w, size, color, brush ? 'brush' : 'body', alignment);
        label.setText(text);
        return label;
    }

    pool(root: Node, id: string, x: number, y: number, w: number, h: number): BaseSprite {
        const node = this.node(root, id, x, y, w, h);
        const sprite = node.addComponent(BaseSprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        sprite.setBorrowedFrame(this.images('Pool/' + id));
        return sprite;
    }

    bind(button: Node, key: string): Node {
        this.keys.set(button, key);
        this.button(button).on(Button.EventType.CLICK, this.activate, this);
        return button;
    }

    hit(root: Node, key: string, x: number, y: number, w: number, h: number): Node {
        return this.bind(this.node(root, key, x, y, w, h), key);
    }

    action(root: Node, key: string, text: string, x: number, y: number, w: number, h = 70, main = false): Node {
        const node = this.sprite(root, main ? 'primary' : 'secondary', x, y, w, h).node;
        this.caption(node, text, w / 2, h / 2 + 1, w - 34, Math.min(31, h * 0.43), main ? '#4f210f' : '#fff1c6', true);
        return this.bind(node, key);
    }

    private activate(button: Button): void {
        const key = this.keys.get(button.node);
        if (key) {
            this.onAction(key);
        }
    }
}
