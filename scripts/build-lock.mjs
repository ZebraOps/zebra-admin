/**
 * 构建互斥锁：同一工程只允许一个构建在跑。
 *
 * 为什么需要：dist 是共享目录，两个 `npm run build` 并行时会互相清场——
 * 实测拿到 `EPERM: rmdir .asset-cache/...` 和 `ENOENT: dist/assets/index-xxx.js`，
 * 而 vite 那半个产物已经写进 dist，公网就白屏了。
 *
 * 用法（串在 build 前后）：
 *   node scripts/build-lock.mjs acquire   # 拿不到锁就退出码 1，后面的命令不会跑
 *   node scripts/build-lock.mjs release
 *
 * 锁文件里有 pid + 时间戳：超过 15 分钟视为陈旧锁（上次构建被强杀留下的），自动接管。
 */
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';

const LOCK = path.resolve('.build.lock');
const STALE_MS = 15 * 60 * 1000;

const mode = process.argv[2];

if (mode === 'acquire') {
  if (existsSync(LOCK)) {
    let info = { pid: 0, at: 0 };
    try {
      info = JSON.parse(readFileSync(LOCK, 'utf8'));
    } catch {
      /* 锁文件写坏也当陈旧处理 */
    }
    const age = Date.now() - (info.at || 0);
    let alive = false;
    if (info.pid) {
      try {
        process.kill(info.pid, 0);   // 只探活，不发信号
        alive = true;
      } catch {
        alive = false;
      }
    }
    if (alive && age < STALE_MS) {
      console.error(
        `[build-lock] 已有构建在跑（pid=${info.pid}，${Math.round(age / 1000)}s 前），本次退出`
      );
      process.exit(1);
    }
    console.error(`[build-lock] 接管陈旧锁（pid=${info.pid || '?'}，${Math.round(age / 1000)}s 前）`);
  }
  writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: Date.now() }));
  console.log(`[build-lock] 已加锁 pid=${process.pid}`);
} else if (mode === 'release') {
  try {
    rmSync(LOCK, { force: true });
  } catch {
    /* 已经没了也算成功 */
  }
  console.log('[build-lock] 已释放');
} else {
  console.error('用法：node scripts/build-lock.mjs acquire|release');
  process.exit(2);
}
