import {canonicalJson,withDigest} from './canonical.mjs';

export function escapeHtml(value){
  return String(value??'').replace(/[&<>"']/g,ch=>({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    '"':'&quot;',
    "'":'&#39;'
  }[ch]));
}

function escapeMarkdown(value){
  return String(value??'').replace(/\|/g,'\\|').replace(/\n/g,' ');
}

export function finalizeReport(report){
  return withDigest(report);
}

export function renderJson(report){
  return canonicalJson(finalizeReport(report));
}

export function renderMarkdown(report){
  const finalized=finalizeReport(report);
  const lines=[
    '# Math Challenge Bank & Scoring Integrity Report',
    '',
    `- Schema: \`${finalized.schema}\``,
    `- Status: **${finalized.ok?'PASS':'FAIL'}**`,
    `- Questions: ${finalized.summary.questions}`,
    `- Violations: ${finalized.summary.violations}`,
    `- Digest (SHA-256): \`${finalized.digest}\``,
    ''
  ];
  if(finalized.baselineDiff){
    lines.push('## Baseline diff','');
    lines.push(`- Identical: ${finalized.baselineDiff.identical?'yes':'no'}`);
    lines.push(`- Regressions: ${finalized.baselineDiff.regressions.length}`,'');
    for(const item of finalized.baselineDiff.regressions){
      lines.push(`- \`${escapeMarkdown(item.code)}\`: ${escapeMarkdown(item.message)}`);
    }
    lines.push('');
  }
  lines.push('## Banks','');
  for(const bank of finalized.banks){
    lines.push(`### ${escapeMarkdown(bank.id)} (${escapeMarkdown(bank.kind)})`,'');
    lines.push(`- Questions: ${bank.questionCount}`);
    lines.push(`- Status: ${bank.ok?'PASS':'FAIL'}`);
    lines.push(`- Tiers: ${escapeMarkdown(JSON.stringify(bank.tierBalance.byTier))}`,'');
  }
  lines.push('## Violations','');
  if(!finalized.violations.length)lines.push('None.','');
  else{
    lines.push('| Code | Bank | Question | Message |','| --- | --- | --- | --- |');
    for(const item of finalized.violations){
      lines.push(`| ${escapeMarkdown(item.code)} | ${escapeMarkdown(item.bank||'')} | ${escapeMarkdown(item.questionId||'')} | ${escapeMarkdown(item.message)} |`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

export function renderHtml(report){
  const finalized=finalizeReport(report);
  const rows=finalized.violations.map(item=>`<tr><td>${escapeHtml(item.code)}</td><td>${escapeHtml(item.bank||'')}</td><td>${escapeHtml(item.questionId||'')}</td><td>${escapeHtml(item.message)}</td></tr>`).join('');
  const banks=finalized.banks.map(bank=>`<li><strong>${escapeHtml(bank.id)}</strong> · ${escapeHtml(bank.kind)} · ${bank.questionCount} questions · ${bank.ok?'PASS':'FAIL'}</li>`).join('');
  const regressions=(finalized.baselineDiff?.regressions||[]).map(item=>`<li><code>${escapeHtml(item.code)}</code> ${escapeHtml(item.message)}</li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Math Integrity Report</title>
<style>
body{font:16px/1.45 system-ui,sans-serif;margin:24px;color:#173452;background:#f7fbfe}
h1{margin-top:0} table{border-collapse:collapse;width:100%;background:#fff}
th,td{border:1px solid #d4e6f0;padding:8px;text-align:left;vertical-align:top}
th{background:#eaf5fc} .pass{color:#087552} .fail{color:#b33344}
code{background:#eef6fb;padding:1px 4px;border-radius:4px}
</style>
</head>
<body>
<h1>Math Challenge Bank &amp; Scoring Integrity Report</h1>
<p>Status: <strong class="${finalized.ok?'pass':'fail'}">${finalized.ok?'PASS':'FAIL'}</strong></p>
<p>Questions: ${escapeHtml(finalized.summary.questions)} · Violations: ${escapeHtml(finalized.summary.violations)}</p>
<p>Digest (SHA-256): <code>${escapeHtml(finalized.digest)}</code></p>
<h2>Banks</h2>
<ul>${banks}</ul>
<h2>Baseline diff</h2>
${finalized.baselineDiff?`<p>Regressions: ${escapeHtml(finalized.baselineDiff.regressions.length)}</p><ul>${regressions||'<li>None.</li>'}</ul>`:'<p>No baseline supplied.</p>'}
<h2>Violations</h2>
${finalized.violations.length?`<table><thead><tr><th>Code</th><th>Bank</th><th>Question</th><th>Message</th></tr></thead><tbody>${rows}</tbody></table>`:'<p>None.</p>'}
</body>
</html>
`;
}

export function renderReport(report,format){
  switch(format){
    case 'json':return renderJson(report);
    case 'markdown':
    case 'md':return renderMarkdown(report);
    case 'html':return renderHtml(report);
    default:{
      const exhaustive=format;
      throw new Error(`unsupported format ${exhaustive}`);
    }
  }
}
