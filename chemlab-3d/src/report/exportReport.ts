import type { JournalEntry } from '../store/lab';
import { CHALLENGES } from '../data/challenges';
import { REACTIONS, REAGENTS } from '../engine/resolver';

export interface ReportInput {
  journal: JournalEntry[];
  discovered: string[];
  challenges: Record<string, boolean>;
  generatedAt?: Date;
}

const KIND_LABEL: Record<JournalEntry['kind'], string> = {
  pour: '投料',
  condition: '条件',
  reaction: '反应',
  result: '结果',
  fail: '失败',
};

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 生成 Markdown 格式的实验报告。 */
export function buildReportMarkdown(input: ReportInput): string {
  const at = input.generatedAt ?? new Date();
  const doneChallenges = CHALLENGES.filter((c) => input.challenges[c.id]);
  const reactions = new Set(input.journal.filter((e) => e.kind === 'reaction' || e.kind === 'result').map((e) => e.text));

  const lines: string[] = [];
  lines.push('# ChemLab 3D 实验报告');
  lines.push('');
  lines.push(`生成时间：${stamp(at)}`);
  lines.push('');
  lines.push('> 本报告由 ChemLab 3D 教学仿真生成，现象与比例经过艺术化简化，不构成真实实验操作指导。');
  lines.push('');
  lines.push('## 一、概览');
  lines.push('');
  lines.push('| 指标 | 数值 |');
  lines.push('| --- | --- |');
  lines.push(`| 实验记录条数 | ${input.journal.length} |`);
  lines.push(`| 涉及反应/结果 | ${reactions.size} |`);
  lines.push(`| 已发现化合物 | ${input.discovered.length} |`);
  lines.push(`| 达成挑战 | ${doneChallenges.length} / ${CHALLENGES.length} |`);
  lines.push(`| 试剂库规模 | ${REAGENTS.length} 种 |`);
  lines.push(`| 反应库规模 | ${REACTIONS.length} 条（另有规则引擎动态推演） |`);
  lines.push('');

  lines.push('## 二、已发现化合物');
  lines.push('');
  if (input.discovered.length === 0) {
    lines.push('_尚未发现任何化合物。_');
  } else {
    lines.push(input.discovered.map((n) => `- ${n}`).join('\n'));
  }
  lines.push('');

  lines.push('## 三、挑战进度');
  lines.push('');
  for (const c of CHALLENGES) {
    lines.push(`- ${input.challenges[c.id] ? '✔' : '○'} ${c.title}${input.challenges[c.id] ? '' : `（${c.desc}）`}`);
  }
  lines.push('');

  lines.push('## 四、实验记录明细');
  lines.push('');
  if (input.journal.length === 0) {
    lines.push('_暂无实验记录。_');
  } else {
    lines.push('| 时间 | 类型 | 内容 | 方程式 |');
    lines.push('| --- | --- | --- | --- |');
    for (const e of input.journal) {
      const eq = (e.equation ?? '').replace(/\|/g, '\\|');
      lines.push(`| ${e.time} | ${KIND_LABEL[e.kind] ?? e.kind} | ${e.text.replace(/\|/g, '\\|')} | ${eq} |`);
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('ChemLab 3D · 3D 化学操作台 · 教学娱乐向仿真');
  return lines.join('\n');
}

/** 触发浏览器下载。 */
export function downloadText(filename: string, text: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 生成便于浏览器「另存为 PDF」的打印视图（隐藏 iframe，避免被弹窗拦截）。 */
export function openPrintableReport(input: ReportInput): void {
  const md = buildReportMarkdown(input);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = input.journal
    .map(
      (e) =>
        `<tr><td>${esc(e.time)}</td><td>${esc(KIND_LABEL[e.kind] ?? e.kind)}</td><td>${esc(e.text)}</td><td class="eq">${esc(e.equation ?? '')}</td></tr>`,
    )
    .join('');
  const challenges = CHALLENGES.map(
    (c) => `<li>${input.challenges[c.id] ? '✔' : '○'} ${esc(c.title)}</li>`,
  ).join('');
  const compounds = input.discovered.length
    ? input.discovered.map((n) => `<li>${esc(n)}</li>`).join('')
    : '<li>尚未发现</li>';

  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>ChemLab 3D 实验报告</title>
<style>
  body { font-family: "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; color: #1a1a1a; margin: 32px; }
  h1 { font-size: 22px; border-bottom: 2px solid #0aa3b8; padding-bottom: 8px; }
  h2 { font-size: 15px; margin-top: 22px; color: #0a6f7d; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #ccc; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #eef6f8; }
  .eq { font-family: Georgia, serif; }
  .meta { color: #666; font-size: 12px; }
  .note { background: #fff8e6; border-left: 3px solid #e0a800; padding: 8px 10px; font-size: 12px; }
  ul { margin: 4px 0 0 18px; padding: 0; font-size: 12px; }
  @media print { body { margin: 12mm; } }
</style></head><body>
<h1>ChemLab 3D 实验报告</h1>
<p class="meta">生成时间：${esc(stamp(input.generatedAt ?? new Date()))} · 记录 ${input.journal.length} 条 · 已发现化合物 ${input.discovered.length} 种 · 挑战 ${CHALLENGES.filter((c) => input.challenges[c.id]).length}/${CHALLENGES.length}</p>
<p class="note">本报告由 ChemLab 3D 教学仿真生成，现象与比例经过艺术化简化，不构成真实实验操作指导。</p>
<h2>已发现化合物</h2><ul>${compounds}</ul>
<h2>挑战进度</h2><ul>${challenges}</ul>
<h2>实验记录明细</h2>
<table><thead><tr><th>时间</th><th>类型</th><th>内容</th><th>方程式</th></tr></thead><tbody>${rows || '<tr><td colspan="4">暂无记录</td></tr>'}</tbody></table>
${md ? '' : ''}
</body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.srcdoc = html;
  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
    setTimeout(() => iframe.remove(), 60000);
  };
  document.body.appendChild(iframe);
}

/** 报告文件名（含日期）。 */
export function reportFilename(at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `chemlab-report-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}.md`;
}