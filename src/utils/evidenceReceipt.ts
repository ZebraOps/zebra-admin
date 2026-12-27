import dayjs from 'dayjs';

export interface EvidenceStep {
  time: string;
  actor?: string;
  stage: string;
  status?: string;
  detail: string;
}

export interface EvidenceReceiptInput {
  kind: 'ai_trace' | 'ai_approval' | 'deploy_task';
  receiptId: string;
  title: string;
  initiator: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  finalStatus: string;
  verifyStatus?: string | null;
  rollbackStatus?: string;
  targetSummary: string;
  preStateOrDiff?: string;
  approvalSummary?: string;
  verificationSummary?: string;
  steps: EvidenceStep[];
}

export async function sha256Hex(text: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const buf = new TextEncoder().encode(text);
      const hash = await window.crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(hash))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below for non-secure HTTP contexts where crypto.subtle is unavailable
  }
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const KIND_LABEL: Record<EvidenceReceiptInput['kind'], string> = {
  ai_trace: 'AI 协同排障与调用链审计回执',
  ai_approval: 'AI 受控写操作审批与验证回执',
  deploy_task: '应用发布与快照差异审计回执'
};

export function buildEvidenceMarkdown(input: EvidenceReceiptInput, digest?: string): string {
  const generatedAt = dayjs().format('YYYY-MM-DD HH:mm:ss');
  const lines: string[] = [
    `# ZebraOps 变更与排障证据单`,
    ``,
    `> **类型**：${KIND_LABEL[input.kind]}  `,
    `> **证据单编号**：\`${input.receiptId}\`  `,
    `> **生成时间**：${generatedAt}  `,
    digest ? `> **内容校验指纹**：\`${digest}\`` : `> **平台准则**：黑白分明 —— 可授权 · 可验证 · 可回放`,
    ``,
    `## 1. 基本要素`,
    ``,
    `| 字段 | 记录值 |`,
    `| --- | --- |`,
    `| 事项标题 | ${input.title.replace(/\|/g, '\\|')} |`,
    `| 发起身份 | \`${input.initiator || '-'}\` |`,
    `| 作用对象 | ${input.targetSummary.replace(/\|/g, '\\|')} |`,
    `| 开始时间 | ${input.startedAt ? dayjs(input.startedAt).format('YYYY-MM-DD HH:mm:ss') : '—'} |`,
    `| 完成时间 | ${input.finishedAt ? dayjs(input.finishedAt).format('YYYY-MM-DD HH:mm:ss') : '—'} |`,
    `| 执行终态 | **${input.finalStatus}** |`,
    `| 执行后验证 (Verify) | **${input.verifyStatus || '—'}** |`,
    `| 回滚就绪状态 | ${input.rollbackStatus || '—'} |`,
    ``
  ];

  if (input.approvalSummary) {
    lines.push(`## 2. 人工审批记录`, ``, input.approvalSummary, ``);
  }

  if (input.preStateOrDiff) {
    lines.push(
      `## 3. 执行前快照与变更差异 (Pre-State / Diff)`,
      ``,
      '```json',
      input.preStateOrDiff.slice(0, 6000),
      '```',
      ``
    );
  }

  if (input.verificationSummary) {
    lines.push(`## 4. 执行后验证结论 (Post-Action Verification)`, ``, input.verificationSummary, ``);
  }

  lines.push(`## 5. 全链路时序流水`, ``);
  if (!input.steps.length) {
    lines.push(`- （无步骤明细）`);
  } else {
    lines.push(`| 时间 | 阶段 | 执行方 | 状态 | 明细 |`, `| --- | --- | --- | --- | --- |`);
    for (const s of input.steps) {
      const t = s.time ? (dayjs(s.time).isValid() ? dayjs(s.time).format('MM-DD HH:mm:ss') : s.time) : '—';
      const detail = (s.detail || '—').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').slice(0, 220);
      lines.push(`| \`${t}\` | ${s.stage} | ${s.actor || '—'} | ${s.status || '—'} | ${detail} |`);
    }
  }

  lines.push(``, `---`, `*由 ZebraOps 平台自动导出 · 原始审计表记录不可篡改*`, ``);
  return lines.join('\n');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openPrintableReceipt(input: EvidenceReceiptInput, digest: string): boolean {
  const win = window.open('', '_blank', 'noopener,noreferrer,width=920,height=860');
  if (!win) return false;
  const generatedAt = dayjs().format('YYYY-MM-DD HH:mm:ss');
  const rowsHtml = input.steps
    .map(s => {
      const t = s.time ? (dayjs(s.time).isValid() ? dayjs(s.time).format('MM-DD HH:mm:ss') : s.time) : '—';
      return `<tr>
        <td class="mono">${escapeHtml(t)}</td>
        <td>${escapeHtml(s.stage)}</td>
        <td class="mono">${escapeHtml(s.actor || '—')}</td>
        <td>${escapeHtml(s.status || '—')}</td>
        <td>${escapeHtml((s.detail || '—').slice(0, 300))}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>ZebraOps 证据单 · ${escapeHtml(input.receiptId)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px; background: #f5f5f5; color: #111111;
    font-family: Inter, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 13px; line-height: 1.55;
  }
  .sheet {
    max-width: 840px; margin: 0 auto; background: #ffffff;
    border: 1px solid #d4d4d4; border-radius: 8px; padding: 32px 36px;
  }
  .head {
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 2px solid #111111; padding-bottom: 16px; margin-bottom: 20px;
  }
  .brand { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #525252; font-weight: 600; }
  h1 { margin: 4px 0 0; font-size: 20px; font-weight: 700; }
  .meta { text-align: right; font-size: 12px; color: #525252; }
  .mono { font-family: "JetBrains Mono", Consolas, monospace; font-size: 12px; }
  h2 { font-size: 14px; font-weight: 600; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #e5e5e5; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
  th, td { border: 1px solid #e5e5e5; padding: 7px 10px; text-align: left; vertical-align: top; }
  th { background: #f5f5f5; font-size: 12px; font-weight: 600; color: #404040; }
  pre {
    background: #fafafa; border: 1px solid #e5e5e5; border-radius: 4px;
    padding: 10px 12px; font-size: 11.5px; overflow-x: auto; white-space: pre-wrap; word-break: break-all;
  }
  .foot {
    margin-top: 24px; padding-top: 12px; border-top: 1px dashed #d4d4d4;
    display: flex; justify-content: space-between; font-size: 11px; color: #737373;
  }
  .toolbar { max-width: 840px; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
  .btn {
    background: #111111; color: #ffffff; border: none; border-radius: 6px;
    padding: 7px 14px; font-size: 12px; cursor: pointer; font-weight: 500;
  }
  @media print {
    body { background: #ffffff; padding: 0; }
    .sheet { border: none; padding: 12px 16px; max-width: none; }
    .toolbar { display: none; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">ZEBRAOPS · IMMUTABLE EVIDENCE RECEIPT</div>
        <h1>${escapeHtml(KIND_LABEL[input.kind])}</h1>
      </div>
      <div class="meta">
        <div>编号：<span class="mono">${escapeHtml(input.receiptId)}</span></div>
        <div>导出时间：<span class="mono">${escapeHtml(generatedAt)}</span></div>
      </div>
    </div>

    <h2>1. 审计核心要素</h2>
    <table>
      <tbody>
        <tr><th width="140">事项标题</th><td>${escapeHtml(input.title)}</td><th width="140">发起身份</th><td class="mono">${escapeHtml(input.initiator || '—')}</td></tr>
        <tr><th>作用对象</th><td colspan="3">${escapeHtml(input.targetSummary)}</td></tr>
        <tr><th>开始时间</th><td class="mono">${escapeHtml(input.startedAt ? dayjs(input.startedAt).format('YYYY-MM-DD HH:mm:ss') : '—')}</td><th>完成时间</th><td class="mono">${escapeHtml(input.finishedAt ? dayjs(input.finishedAt).format('YYYY-MM-DD HH:mm:ss') : '—')}</td></tr>
        <tr><th>执行终态</th><td><b>${escapeHtml(input.finalStatus)}</b></td><th>执行后验证 (Verify)</th><td><b>${escapeHtml(input.verifyStatus || '—')}</b></td></tr>
        <tr><th>回滚就绪状态</th><td colspan="3">${escapeHtml(input.rollbackStatus || '—')}</td></tr>
      </tbody>
    </table>

    ${input.approvalSummary ? `<h2>2. 人工审批记录</h2><div>${escapeHtml(input.approvalSummary)}</div>` : ''}
    ${input.preStateOrDiff ? `<h2>3. 执行前快照与变更差异</h2><pre class="mono">${escapeHtml(input.preStateOrDiff.slice(0, 6000))}</pre>` : ''}
    ${input.verificationSummary ? `<h2>4. 执行后验证结论</h2><div>${escapeHtml(input.verificationSummary)}</div>` : ''}

    <h2>5. 全链路时序流水</h2>
    <table>
      <thead>
        <tr><th width="115">时间</th><th width="110">阶段</th><th width="110">执行方</th><th width="90">状态</th><th>明细</th></tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="5">无步骤明细</td></tr>'}</tbody>
    </table>

    <div class="foot">
      <span>ZebraOps 黑白分明 · 可授权 · 可验证 · 可回放</span>
      <span class="mono">Digest: ${escapeHtml(digest)}</span>
    </div>
  </div>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
