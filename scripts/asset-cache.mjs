/**
 * 保住上一版构建的 chunk：部署后仍开着旧标签页的人，懒加载时还按旧文件名取 chunk，
 * dist 被 vite 清空后这些请求就是 404（表现为 Failed to fetch dynamically imported module）。
 *
 * 用法（package.json 里串联）：
 *   node scripts/asset-cache.mjs save     # vite build 之前：把当前 dist/assets 快照到缓存
 *   node scripts/asset-cache.mjs restore  # vite build 之后：把新构建缺的旧文件补回去
 *
 * 只保留最近 2 个版本的快照，避免无限增长。
 */
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist/assets');
const CACHE = path.resolve('.asset-cache');
const KEEP_VERSIONS = 2;

async function save() {
  if (!existsSync(DIST)) {
    console.log('[asset-cache] 没有 dist/assets，跳过快照');
    return;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(CACHE, stamp);
  // 逐文件拷：两个构建撞在一起时 dist 会在拷贝过程中被清空，
  // 整目录 cp 会抛 ENOENT 把整个 build 打断；单个文件消失就跳过。
  await mkdir(target, { recursive: true });
  let copied = 0;
  let vanished = 0;
  for (const file of await readdir(DIST)) {
    try {
      await cp(path.join(DIST, file), path.join(target, file));
      copied += 1;
    } catch {
      vanished += 1;
    }
  }
  if (vanished) console.log(`[asset-cache] 快照时有 ${vanished} 个文件已消失（并发构建），跳过`);
  const versions = (await readdir(CACHE)).sort();
  for (const old of versions.slice(0, Math.max(0, versions.length - KEEP_VERSIONS))) {
    await rm(path.join(CACHE, old), { recursive: true, force: true });
  }
  console.log(`[asset-cache] 快照 ${stamp}（保留 ${Math.min(versions.length, KEEP_VERSIONS)} 版）`);
}

async function restore() {
  if (!existsSync(CACHE) || !existsSync(DIST)) {
    console.log('[asset-cache] 无可回填');
    return;
  }
  await mkdir(DIST, { recursive: true });
  const current = new Set(await readdir(DIST));
  let added = 0;
  for (const version of (await readdir(CACHE)).sort().reverse()) {
    const dir = path.join(CACHE, version);
    const st = await stat(dir).catch(() => null);
    if (!st?.isDirectory()) continue;
    for (const file of await readdir(dir)) {
      if (current.has(file)) continue;
      try {
        await cp(path.join(dir, file), path.join(DIST, file));
      } catch {
        continue;                      // 目标目录正在被另一个构建重写，跳过
      }
      current.add(file);
      added += 1;
    }
  }
  console.log(`[asset-cache] 回填旧 chunk ${added} 个（旧标签页不必刷新也能继续）`);
}

const mode = process.argv[2];
if (mode === 'save') await save();
else if (mode === 'restore') await restore();
else console.error('用法：node scripts/asset-cache.mjs save|restore');
