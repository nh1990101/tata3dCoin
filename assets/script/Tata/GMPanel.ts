import { BlockInputEvents, Node } from 'cc';
import { HallUI } from './HallUI';
import { Journey } from './Journey';
import { Rules } from './Rules';
import { LocalGM } from './LocalGM';

const gold = '#ffdc91';
const mint = '#94edce';
const muted = '#bddbd8';
const coinSteps = [1, 10, 100, 1000];
const stagesPerChapter = 3;
const stagesPerPage = stagesPerChapter * 2;

/** 只允许使用界面列出的本地操作。切换选项只预览，保存时才交给主场景提交。 */
export class GMPanel {
    private panel: Node | null = null;
    private draft = new LocalGM();
    private restoring = false;
    private hasBackup = false;
    private stagePage = 0;

    private get pageCount(): number {
        return Math.max(1, Math.ceil(Rules.stages.length / stagesPerPage));
    }

    get visible(): boolean {
        return this.panel !== null;
    }

    constructor(private readonly parent: Node, private readonly ui: HallUI, private readonly player: Journey, private readonly submit: (change: LocalGM | null) => void) {
    }

    /** 仅打开面板时按存档定位，全部通关后落在末页。 */
    show(hasBackup: boolean): void {
        this.draft = new LocalGM();
        this.restoring = false;
        this.hasBackup = hasBackup;
        const current = Math.floor((this.player.stage - 1) / stagesPerPage);
        this.stagePage = Math.max(0, Math.min(current, this.pageCount - 1));
        this.render();
    }

    close(): void {
        if (this.panel) {
            this.panel.active = false;
            this.panel.destroy();
            this.panel = null;
        }
    }

    error(message: string): void {
        this.restoring = false;
        this.render(message);
    }

    /** 翻页只改变浏览位置，已选关卡和战币沿用同一份草稿。 */
    handle(key: string): void {
        if (!this.panel) {
            return;
        }
        if (key === 'gmClose') {
            this.close();
            return;
        }
        if (this.restoring) {
            if (key === 'gmRestore') {
                this.submit(null);
                return;
            }
            this.restoring = false;
        } else if (key === 'gmUndo') {
            this.restoring = this.hasBackup;
        } else if (key === 'gmPrevious' || key === 'gmNext') {
            const next = this.stagePage + (key === 'gmNext' ? 1 : -1);
            if (next < 0 || next >= this.pageCount) {
                return;
            }
            this.stagePage = next;
        } else if (key === 'gmSave') {
            if (!this.draft.changed) {
                this.render('请先选择关卡或添加战币');
                return;
            }
            this.submit(this.draft);
            return;
        } else if (key.startsWith('gmLevel')) {
            const stage = Number(key.slice(7));
            if (Rules.stages[stage - 1]) {
                this.draft.stage = this.draft.stage === stage ? 0 : stage;
            }
        } else if (key.startsWith('gmAdd')) {
            const amount = Number(key.slice(5));
            if (coinSteps.includes(amount) && this.draft.coins + amount <= 999999) {
                this.draft.coins += amount;
            }
        } else if (key === 'gmClear') {
            this.draft.coins = 0;
        } else if (key === 'gmFill') {
            this.draft.coins = Math.max(0, this.player.stockLimit - this.player.coins);
        } else {
            return;
        }
        this.render();
    }

    private stageNumber(id: number): string {
        return Math.ceil(id / stagesPerChapter) + '-' + ((id - 1) % stagesPerChapter + 1);
    }

    private stageName(id: number): string {
        const stage = Rules.stages[id - 1];
        return stage ? this.stageNumber(id) + '  ' + stage.name : '全部通关';
    }

    /** 首尾页保留按钮位置，置暗的一侧不注册点击。 */
    private pageButton(page: Node, previous: boolean): void {
        const enabled = previous ? this.stagePage > 0 : this.stagePage + 1 < this.pageCount;
        const x = previous ? 107 : 433;
        const button = this.ui.box(page, x, 180, 122, 48, enabled ? '#11454a' : '#0c2831', enabled ? '#dcb16c' : '#355455').node;
        this.ui.caption(button, previous ? '‹  上一页' : '下一页  ›', 61, 24, 112, 20, enabled ? gold : '#76928f');
        if (enabled) {
            this.ui.bind(button, previous ? 'gmPrevious' : 'gmNext');
        }
    }

    private render(error = ''): void {
        this.close();
        const ui = this.ui;
        const page = ui.sprite(this.parent, 'Mountain', 270, 480, 540, 960).node;
        this.panel = page;
        page.addComponent(BlockInputEvents);
        ui.caption(page, 'GM · 单机调试', 270, 59, 365, 39, gold, true);
        const close = ui.box(page, 488, 51, 66, 45).node;
        ui.caption(close, '关闭', 33, 22, 60, 18);
        ui.bind(close, 'gmClose');
        ui.box(page, 270, 276, 494, 358, '#071e29f7');
        ui.caption(page, '重设关卡', 112, 126, 150, 28, gold, true);
        ui.caption(page, '当前   ' + this.stageName(this.player.stage), 363, 126, 255, 20, mint);
        this.pageButton(page, true);
        this.pageButton(page, false);
        ui.caption(page, '第 ' + (this.stagePage + 1) + ' / ' + this.pageCount + ' 页', 270, 180, 182, 21, mint);
        const start = this.stagePage * stagesPerPage;
        const stages = Rules.stages.slice(start, start + stagesPerPage);
        for (let i = 0; i < stages.length; i++) {
            const stage = stages[i];
            const selected = this.draft.stage === stage.id;
            const box = ui.box(page, 116 + (i % stagesPerChapter) * 154, 258 + Math.floor(i / stagesPerChapter) * 93, 141, 81, selected ? '#94331f' : '#143944', selected ? '#ffdc83' : '#517973', 10).node;
            const top = this.stageNumber(stage.id) + (stage.boss ? ' · 首领' : '');
            ui.caption(box, top, 70, 21, 127, 16, selected ? gold : mint);
            ui.caption(box, stage.name, 70, 54, 128, 25, '#fff3d1', true);
            ui.bind(box, 'gmLevel' + stage.id);
        }
        const stageNote = this.draft.stage ? '将退出当前战斗，保留养成、物品和币池' : '可重打已通关关卡，再点已选关卡可取消';
        ui.caption(page, stageNote, 270, 422, 444, 18, this.draft.stage ? gold : muted);
        ui.box(page, 270, 583, 494, 226, '#071e29f7');
        ui.caption(page, '增加战币', 112, 507, 150, 28, gold, true);
        const p = this.player;
        ui.caption(page, '库存 ' + p.coins + '/' + p.stockLimit + '   ·   储备 ' + p.reserve, 361, 507, 254, 18, mint);
        for (let i = 0; i < coinSteps.length; i++) {
            const step = coinSteps[i];
            const cell = ui.box(page, 97.5 + i * 115, 567, 103, 56, '#14454b', '#c4994d').node;
            ui.caption(cell, '+' + step, 51, 28, 89, 23, '#ffdc8b');
            ui.bind(cell, 'gmAdd' + step);
        }
        const fill = ui.box(page, 141, 635, 177, 45, '#0c353b', '#5d9c8d').node;
        ui.caption(fill, '补满库存', 88, 22, 155, 18, mint);
        ui.bind(fill, 'gmFill');
        const clear = ui.box(page, 393, 635, 177, 45, '#0c353b', '#5d9c8d').node;
        ui.caption(clear, '取消加币', 88, 22, 155, 18, muted);
        ui.bind(clear, 'gmClear');
        ui.caption(page, '超过上限的战币转入储备，投币后自动补入', 270, 677, 465, 16, muted);
        const next = this.draft.preview(this.player);
        const level = this.draft.stage ? this.stageName(this.draft.stage) : '关卡不变';
        let line = level + '     战币 +' + this.draft.coins;
        let detail = '保存后    库存 ' + next.coins + '    储备 ' + next.reserve;
        if (this.restoring) {
            line = '恢复上一次 GM 修改前的完整存档？';
            detail = '该次修改之后的进度和收益也会回退';
        }
        ui.caption(page, error || line, 270, 743, 482, 22, error ? '#ff9889' : gold);
        ui.caption(page, detail, 270, 784, 470, 18, muted);
        if (this.restoring) {
            ui.action(page, 'gmCancel', '取消', 138, 860, 211, 78);
            ui.action(page, 'gmRestore', '确认恢复', 382, 860, 246, 78, true);
        } else {
            if (this.hasBackup) {
                ui.action(page, 'gmUndo', '恢复备份', 138, 860, 211, 78);
            } else {
                ui.caption(page, '暂无备份', 138, 860, 194, 22, muted);
            }
            ui.action(page, 'gmSave', this.draft.stage ? '保存并去选关' : '保存修改', 382, 860, 257, 78, true);
        }
        ui.caption(page, '仅本机生效   ·   保存前自动备份   ·   F2 开关', 270, 925, 446, 16, muted);
    }
}
