import { builtinResMgr, Color, gfx, Material, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';

/** 同一层共用一张径向衰减纹理和一个叠加材质。固定容量，避免为粒子反复创建组件。 */
export class AuraLayer {
    private readonly texture = new Texture2D();
    private readonly frame = new SpriteFrame();
    private readonly material = new Material();
    private readonly pool: BaseSprite[] = [];
    private readonly tint = new Color();
    private used = 0;
    private previous = 0;

    constructor(parent: Node, capacity: number) {
        const size = 96;
        const pixels = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const r = Math.hypot(x - 47.5, y - 47.5) / 48;
                const a = Math.pow(Math.max(0, 1 - r * r), 3) / (1 + 12 * r * r);
                const i = (y * size + x) * 4;
                pixels[i] = 255;
                pixels[i + 1] = 255;
                pixels[i + 2] = 255;
                pixels[i + 3] = Math.round(255 * a);
            }
        }
        this.texture.reset({ width: size, height: size, format: Texture2D.PixelFormat.RGBA8888 });
        this.texture.uploadData(pixels);
        this.frame.texture = this.texture;
        this.frame.packable = false;
        this.material.copy(builtinResMgr.get<Material>('ui-sprite-material'));
        this.material.overridePipelineStates({
            blendState: {
                targets: [{
                    blend: true,
                    blendSrc: gfx.BlendFactor.SRC_ALPHA,
                    blendDst: gfx.BlendFactor.ONE,
                    blendSrcAlpha: gfx.BlendFactor.ONE,
                    blendDstAlpha: gfx.BlendFactor.ONE_MINUS_SRC_ALPHA
                }]
            }
        });
        const root = new Node('流光');
        root.layer = parent.layer;
        root.addComponent(UITransform).setContentSize(540, 960);
        parent.addChild(root);
        root.once(Node.EventType.NODE_DESTROYED, this.release, this);
        for (let i = 0; i < capacity; i++) {
            const node = new Node('光斑');
            node.layer = parent.layer;
            node.active = false;
            root.addChild(node);
            node.addComponent(UITransform).setContentSize(1, 1);
            const sprite = node.addComponent(BaseSprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.setBorrowedFrame(this.frame);
            sprite.customMaterial = this.material;
            this.pool.push(sprite);
        }
    }

    private release(): void {
        this.material.destroy();
        this.frame.destroy();
        this.texture.destroy();
    }

    begin(): void {
        this.used = 0;
    }

    glow(x: number, y: number, w: number, h: number, hex: string, opacity: number, angle = 0): void {
        if (opacity < 0.01 || w < 1 || h < 1 || this.used >= this.pool.length) {
            return;
        }
        const sprite = this.pool[this.used++];
        this.tint.fromHEX(hex);
        this.tint.a = Math.round(255 * Math.min(1, opacity));
        sprite.color = this.tint;
        sprite.node.setPosition(x - 270, 480 - y);
        sprite.node.setScale(w, h, 1);
        sprite.node.angle = angle;
        sprite.node.active = true;
    }

    end(): void {
        for (let i = this.used; i < this.previous; i++) {
            this.pool[i].node.active = false;
        }
        this.previous = this.used;
    }

    clear(): void {
        this.begin();
        this.end();
    }
}
