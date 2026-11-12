/**
 * 构建入口：加锁 → 跑真正的构建 → finally 释放锁。
 *
 * 为什么不用 `acquire && ... && release` 串在 package.json 里：
 * npm 在 Windows 上用 cmd.exe 执行脚本，`;` 不当作命令分隔符，
 * `restore; release` 会被整行交给一个进程，release 永远不执行，锁就留在磁盘上。
 * 用 Node 兜住，跨平台一致。
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';

const LOCK = '.build.lock';
const STALE_MS = 15 * 60 * 1000;

function acquire() {
  if (existsSync(LOCK)) {
    let info = { pid: 0, at: 0 };
    try {
      info = JSON.parse(readFileSync(LOCK, 'utf8'));
    } catch {
      /* 写坏的锁按陈旧处理 */
    }
    const age = Date.now() - (info.at || 0);
    let alive = false;
    if (info.pid) {
      try {
        process.kill(info.pid, 0);
        alive = true;
      } catch {
        alive = false;
      }
    }
    if (alive && age < STALE_MS) {
      console.error(`[build-lock] 已有构建在跑（pid=${info.pid}，${Math.round(age / 1000)}s 前），本次退出`);
      process.exit(1);
    }
    console.error(`[build-lock] 接管陈旧锁（pid=${info.pid || '?'}）`);
  }
  writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: Date.now() }));
}

function release() {
  rmSync(LOCK, { force: true });
}

acquire();
const child = spawn('npm run build:inner', { stdio: 'inherit', shell: true });
child.on('exit', (code) => {
  release();
  process.exit(code ?? 1);
});
