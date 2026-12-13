import type { Battle, Prize } from './Battle';

/** 铜钱与法宝共用相同的圆形碰撞体；法宝身份从入池保留到越过前沿。 */
export interface CoinPiece {
    item: string;
    x: number;
    depth: number;
    speedX: number;
    speedDepth: number;
    spin: number;
    age: number;
    lane: number;
}

export interface CoinWin {
    piece: CoinPiece;
    prize: Prize;
    streak: number;
    age: number;
}

export class CoinTable {
    public readonly pile: CoinPiece[] = [];
    public readonly incoming: CoinPiece[] = [];
    public readonly falling: CoinPiece[] = [];
    public readonly wins: CoinWin[] = [];
    public lane = 2;
    public time = 0;
    public front = 15;
    public paid = 0;
    public totalWins = 0;
    public held = false;
    public cooldown = 0;

    private readonly step = 1 / 90;
    private readonly radius = 31;
    private readonly halfWidth = 350;
    private readonly edge = 512;
    private readonly drops = ['sword', 'elixir', 'gourd', 'scroll'];
    private readonly initial: Record<number, string> = {
        75: 'sword',
        71: 'elixir',
        78: 'gourd',
        66: 'scroll',
        54: 'elixir',
        48: 'sword',
        41: 'gourd',
        32: 'scroll',
        25: 'gourd',
        18: 'elixir',
        2: 'sword',
        6: 'scroll'
    };
    private elapsed = 0;
    private previousWin = -1;
    private streak = 0;

    constructor(private readonly battle: Battle, private readonly sound: (id: string) => void) {
        this.reset();
    }

    /** 仅在新局铺币；关闭聚宝阁时冻结进度。 */
    public reset(): void {
        this.pile.length = 0;
        this.incoming.length = 0;
        this.falling.length = 0;
        this.wins.length = 0;
        this.time = 0;
        this.elapsed = 0;
        this.cooldown = 0;
        this.lane = 2;
        this.front = 15;
        this.paid = 0;
        this.totalWins = 0;
        this.held = false;
        this.streak = 0;
        this.previousWin = -1;
        const nearEdge = [0, 3, 5, 7, 10];
        for (let row = 0; row < 8; row++) {
            const count = 10 + row % 2;
            for (let column = 0; column < count; column++) {
                const backGap = row === 2 && (column === 2 || column === 7);
                const frontGap = row === 5 && (column === 1 || column === 8);
                if (backGap || frontGap) {
                    continue;
                }
                const x = (column - (count - 1) * 0.5) * 62.3;
                const depth = row === 7 && nearEdge.indexOf(column) >= 0 ? 508 : 116 + row * 54.4;
                const id = column < 10 ? this.initial[row * 10 + column] : '';
                this.pile.push(this.createPiece(x, depth, id || ''));
            }
        }
    }

    private createPiece(x: number, depth: number, item: string): CoinPiece {
        return {
            item,
            x,
            depth,
            speedX: 0,
            speedDepth: 0,
            spin: Math.random() * Math.PI * 2,
            age: 0,
            lane: this.lane
        };
    }

    /** 每六投补一件实物道具。仅扣费成功时出币，落袋之前不发奖。 */
    public press(): void {
        if (this.battle.mode !== 'shop' || this.held) {
            return;
        }
        this.held = true;
        this.feed();
    }

    private feed(): void {
        if (this.cooldown > 0) {
            return;
        }
        this.cooldown = 0.33;
        if (!this.battle.spend()) {
            this.held = false;
            this.sound('click');
            return;
        }
        this.paid++;
        const drop = (this.paid / 6 - 1) % this.drops.length;
        const item = this.paid % 6 === 0 ? this.drops[drop] : '';
        const x = 140 * (this.lane - 2) + (Math.random() - 0.5) * 26;
        this.incoming.push(this.createPiece(x, 0, item));
        this.sound('coin');
    }

    /** 固定步长让推板在不同刷新率下保持相同的周期和出币间隔。 */
    public update(dt: number): void {
        if (this.battle.mode !== 'shop') {
            return;
        }
        this.elapsed += Math.max(0, Math.min(0.15, dt));
        while (this.elapsed >= this.step) {
            this.elapsed -= this.step;
            this.time += this.step;
            this.cooldown -= this.step;
            this.front = 49 - 34 * Math.cos(2 * Math.PI * this.time / 1.88);
            if (this.held) {
                this.feed();
            }
            this.landPieces();
            this.pushPile();
            this.collect();
        }
        this.pile.sort((a, b) =>
            a.depth - b.depth
        );
    }

    /** 从选中的入口滑入推台，给入口附近的筹码施加向前的冲量。 */
    private landPieces(): void {
        for (let index = this.incoming.length - 1; index >= 0; index--) {
            const piece = this.incoming[index];
            piece.age += this.step;
            if (piece.age < 0.4) {
                continue;
            }
            this.incoming.splice(index, 1);
            for (const other of this.pile) {
                const distance = Math.abs(other.x - piece.x);
                other.speedDepth += 110 * Math.max(0, 1 - distance / 104);
            }
            piece.age = 0;
            piece.depth = this.front + this.radius + 1;
            piece.speedDepth = 260;
            piece.speedX = Math.random() * 70 - 35;
            this.pile.push(piece);
        }
    }

    /** 依次约束推板、两侧挡板与圆形接触，让推力沿多排相邻筹码传递。 */
    private pushPile(): void {
        const friction = Math.exp(-this.step * 7);
        const wall = this.halfWidth - this.radius;
        const diameter = this.radius * 2;
        for (const piece of this.pile) {
            piece.x += piece.speedX * this.step;
            piece.depth += piece.speedDepth * this.step;
            piece.speedX *= friction;
            piece.speedDepth *= friction;
            piece.spin += piece.speedX * this.step * 0.013;
        }
        for (let pass = 0; pass < 6; pass++) {
            for (let index = 0; index < this.pile.length; index++) {
                const current = this.pile[index];
                if (Math.abs(current.x) > wall) {
                    current.x = Math.max(-wall, Math.min(wall, current.x));
                    current.speedX *= -0.28;
                }
                current.depth = Math.max(current.depth, this.front + this.radius);
                for (let next = index + 1; next < this.pile.length; next++) {
                    const other = this.pile[next];
                    const gap = other.depth - current.depth;
                    if (Math.abs(gap) >= diameter) {
                        continue;
                    }
                    const offset = other.x - current.x;
                    const squared = gap * gap + offset * offset;
                    if (squared < diameter * diameter) {
                        this.resolveContact(current, other, offset, gap, Math.sqrt(squared));
                    }
                }
            }
        }
    }

    private resolveContact(current: CoinPiece, other: CoinPiece, offset: number, gap: number, distance: number): void {
        const normalX = distance ? offset / distance : 0;
        const normalZ = distance ? gap / distance : 1;
        const overlap = this.radius - distance * 0.5;
        current.x -= normalX * overlap;
        current.depth -= normalZ * overlap;
        other.x += normalX * overlap;
        other.depth += normalZ * overlap;
        const relativeX = (other.speedX - current.speedX) * normalX;
        const relativeZ = (other.speedDepth - current.speedDepth) * normalZ;
        const impulse = (relativeX + relativeZ) * 0.57;
        if (impulse < 0) {
            current.speedX += impulse * normalX;
            current.speedDepth += impulse * normalZ;
            other.speedX -= impulse * normalX;
            other.speedDepth -= impulse * normalZ;
        }
    }

    /** 越线即移出碰撞池，动画只读结算结果，重开界面不会重复发奖。 */
    private collect(): void {
        for (let index = this.falling.length - 1; index >= 0; index--) {
            const piece = this.falling[index];
            piece.age += this.step;
            if (piece.age >= 0.5) {
                this.falling.splice(index, 1);
            }
        }
        for (let index = this.pile.length - 1; index >= 0; index--) {
            const piece = this.pile[index];
            if (piece.depth < this.edge) {
                continue;
            }
            this.pile.splice(index, 1);
            piece.age = 0;
            piece.depth = this.edge;
            this.falling.push(piece);
            const prize = piece.item ? this.battle.item(piece.item) : this.battle.reward();
            this.streak = this.time - this.previousWin < 0.65 ? this.streak + 1 : 1;
            this.previousWin = this.time;
            this.totalWins++;
            this.wins.push({ piece, prize, streak: this.streak, age: 0 });
            if (piece.item || this.streak === 1 || this.streak === 3) {
                const special = piece.item || this.streak >= 3 || /稀有|绝品/.test(prize.rarity);
                this.sound(special ? 'jackpot' : 'prize');
            }
        }
    }
}
