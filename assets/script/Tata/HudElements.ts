import { BlockInputEvents, Button, Color, Font, Graphics, HorizontalTextAlignment, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { BaseBtn } from '../Component/BaseComp/BaseBtn';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';

/** 沿用 540 × 960 设计稿。坐标以父节点左上角为原点，指定子节点中心位置。 */
export class HudElements {
    constructor(private readonly art: (path: string) => SpriteFrame, private readonly brush: Font) {
    }

    /** 所有控件继承游戏层，避免被其他相机重复绘制。 */
    node(parent: Node, name: string, x: number, y: number, width: number, height: number): Node {
        const rect = parent.getComponent(UITransform);
        const child = new Node(name);
        child.layer = parent.layer;
        child.addComponent(UITransform).setContentSize(width, height);
        child.setPosition(x - rect.width / 2, rect.height / 2 - y);
        parent.addChild(child);
        return child;
    }

    /** 保留图标透明边距，切换冷却帧时按钮和中心文字位置固定。 */
    sprite(parent: Node, id: string, x: number, y: number, width: number, height: number): BaseSprite {
        const node = this.node(parent, id, x, y, width, height);
        const image = node.addComponent(BaseSprite);
        image.sizeMode = Sprite.SizeMode.CUSTOM;
        image.trim = false;
        this.frame(image, id);
        return image;
    }

    /** 所用图片统一由场景持有。 */
    frame(image: BaseSprite, id: string): void {
        const frame = this.art('Hud/' + id);
        if (image.spriteFrame !== frame) {
            image.setBorrowedFrame(frame);
        }
    }

    /** 进度条裁切原图，保留弹药分段和边缘斜切。 */
    bar(parent: Node, id: string, x: number, y: number, width: number, height: number): BaseSprite {
        const bar = this.sprite(parent, id, x, y, width, height);
        bar.type = Sprite.Type.FILLED;
        bar.fillType = Sprite.FillType.HORIZONTAL;
        bar.fillStart = 0;
        bar.fillRange = 1;
        return bar;
    }

    /** 按钮只负责触摸反馈，声效交给战斗统一处理。 */
    button(node: Node): Node {
        const button = node.addComponent(BaseBtn);
        button.enableClickSound = false;
        button.target = node;
        button.transition = Button.Transition.SCALE;
        button.zoomScale = 0.96;
        button.duration = 0.08;
        return node;
    }

    /** 标题使用原作书法字体，正文和数值单独排版，避免长数值压住相邻控件。 */
    label(parent: Node, name: string, x: number, y: number, width: number, size: number, hex: string, face: 'brush' | 'body' | 'number' = 'brush', alignment = HorizontalTextAlignment.CENTER): BaseLabel {
        const node = this.node(parent, name, x, y, width, size * 1.6 + 6);
        const label = node.addComponent(BaseLabel);
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.horizontalAlign = alignment;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.fontSize = size;
        label.lineHeight = Math.ceil(size * 1.2);
        label.color = new Color().fromHEX(hex);
        label.setText('');
        if (face === 'brush' && this.brush) {
            label.font = this.brush;
        } else if (face === 'number') {
            label.fontFamily = 'Georgia';
            label.isBold = true;
        }
        return label;
    }

    /** 战斗信息叠在场景上时保留深色描边。 */
    readout(parent: Node, name: string, x: number, y: number, width: number, size: number, hex: string, face: 'brush' | 'body' | 'number' = 'brush', alignment = HorizontalTextAlignment.CENTER): BaseLabel {
        const label = this.label(parent, name, x, y, width, size, hex, face, alignment);
        label.enableOutline = true;
        label.outlineColor = new Color(22, 14, 8, 165);
        label.outlineWidth = 1.5;
        return label;
    }

    /** 战中弹窗共用黛青底、鎏金压边和山影，避免复用已经烘焙旧规则文字的背景图。 */
    modal(parent: Node, title: string): Node {
        const page = this.node(parent, title, 270, 480, 540, 960);
        page.addComponent(BlockInputEvents);
        const ink = page.addComponent(Graphics);
        ink.fillColor = new Color(4, 20, 28, 230);
        ink.rect(-270, -480, 540, 960);
        ink.fill();
        for (let i = 0; i < 14; i++) {
            ink.fillColor = new Color(34, 104, 104, 16);
            ink.ellipse(0, 402, 300 - i * 15, 270 - i * 12);
            ink.fill();
        }
        for (const sign of [-1, 1]) {
            for (const y of [-480, 250]) {
                ink.fillColor = new Color(31, 76, 76, 166);
                ink.moveTo(sign * 270, y + 190);
                ink.lineTo(sign * 239, y + 140);
                ink.lineTo(sign * 216, y + 168);
                ink.lineTo(sign * 186, y + 81);
                ink.lineTo(sign * 164, y + 98);
                ink.lineTo(sign * 98, y);
                ink.lineTo(sign * 270, y);
                ink.close();
                ink.fill();
                ink.fillColor = new Color(11, 42, 48, 230);
                ink.moveTo(sign * 270, y + 104);
                ink.lineTo(sign * 234, y + 60);
                ink.lineTo(sign * 203, y + 97);
                ink.lineTo(sign * 123, y);
                ink.lineTo(sign * 270, y);
                ink.close();
                ink.fill();
            }
            ink.lineWidth = 1.2;
            ink.strokeColor = new Color(238, 193, 109, 159);
            for (const y of [-415, 368]) {
                ink.moveTo(sign * 270, y);
                ink.lineTo(sign * 224, y);
                ink.lineTo(sign * 215, y + 9);
                ink.lineTo(sign * 174, y + 9);
                ink.moveTo(sign * 270, y - 6);
                ink.lineTo(sign * 195, y - 6);
                ink.lineTo(sign * 187, y + 2);
                ink.lineTo(sign * 148, y + 2);
                ink.stroke();
            }
        }
        ink.strokeColor = new Color(235, 197, 120, 100);
        ink.circle(0, 383, 81);
        ink.stroke();
        ink.circle(0, 383, 86);
        ink.stroke();
        this.readout(page, '标题', 270, 88, 430, 58, '#ffe6a6').setText(title);
        return page;
    }
}
