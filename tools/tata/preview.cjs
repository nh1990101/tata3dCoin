'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const directory = path.resolve(__dirname, '../../build/web-mobile');
if (!fs.existsSync(path.join(directory, 'index.html'))) {
    console.error('请先用 Creator 构建 Web Mobile 到 build/web-mobile。');
    process.exit(1);
}
const root = fs.realpathSync(directory);
const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};
const host = '127.0.0.1';
const port = 18788;
const url = 'http://' + host + ':' + port + '/';

// 固定本机端口，让同一浏览器能找回上一次的单机存档。
const server = http.createServer((req, res) => {
    if (req.headers.host !== host + ':' + port || !['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(403).end();
        return;
    }
    let file;
    try {
        let name = decodeURIComponent(new URL(req.url, url).pathname);
        if (name === '/') name = '/index.html';
        if (name === '/favicon.ico') {
            res.writeHead(204).end();
            return;
        }
        if (name.includes(':') || name.includes('\\')) throw new Error('bad path');
        const local = path.resolve(root, '.' + name);
        if (!local.startsWith(root + path.sep)) throw new Error('bad path');
        file = fs.realpathSync(local);
        if (!file.startsWith(root + path.sep)) throw new Error('bad link');
    } catch {
        res.writeHead(404).end();
        return;
    }
    fs.stat(file, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404).end();
            return;
        }
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Math.min(stat.size - 1, Number(range[2])) : stat.size - 1;
        if (range && start > end) {
            res.writeHead(416, {'Content-Range': 'bytes */' + stat.size}).end();
            return;
        }
        const headers = {
            'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
            'Content-Length': end - start + 1,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
        };
        if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
        res.writeHead(range ? 206 : 200, headers);
        if (req.method === 'HEAD' || !stat.size) {
            res.end();
            return;
        }
        const stream = fs.createReadStream(file, {start, end});
        stream.on('error', () => res.destroy());
        res.on('close', () => stream.destroy());
        stream.pipe(res);
    });
});
server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '本机 18788 端口已占用，请检查是否已启动。' : error.message);
    process.exitCode = 1;
});
server.listen(port, host, () => {
    console.log('塔塔联盟 · 云阙关   ' + url);
    console.log('保持窗口打开，按 Ctrl+C 停止本机服务。');
    if (process.argv.includes('--open') && process.platform === 'win32') {
        const browser = spawn('explorer.exe', [url], {stdio: 'ignore', windowsHide: true});
        browser.on('error', () => console.log('请手动访问 ' + url));
    }
});
