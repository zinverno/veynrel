// Test-only plugin loaded from the throwaway vault. Only Companion is simulated.
const { Plugin, apiVersion } = require('obsidian');
const fs = require('node:fs');
const http = require('node:http');
const { createHash } = require('node:crypto');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const proposal = {
  proposalId: '11111111-1111-4111-8111-111111111111', operation: 'UPDATE_NOTE', path: 'Target.md',
  status: 'PENDING', createdAt: 1, updatedAt: 1, claimedAt: null, claimExpiresAt: null,
  appliedAt: null, statusCode: null, summary: 'Synthetic preview',
  baseContent: '# Plan\nold\n', baseContentHash: 'f03b18447387165b',
  proposedContent: '# Plan\nnew\n', proposedContentHash: '0dab5691c5f8435c',
};
const conflict = fs.existsSync('/tmp/conflict');
const report = { obsidian: apiVersion, electron: process.versions.electron, steps: {}, approveClicks: 0 };
const calls = [], writes = [];
const server = http.createServer(async (req, res) => {
  const route = req.url.split('/proposals')[1];
  let reply;
  if (route === '?cursor=') reply = { proposals: proposal.status === 'PENDING' ? [proposal] : [], nextCursor: null };
  else if (route === '/' + proposal.proposalId) reply = { proposal };
  else if (route === '/' + proposal.proposalId + '/claim') {
    calls.push('claim');
    proposal.status = 'CLAIMED';
    reply = { proposal, leaseDurationMs: 120000,
      claimId: '22222222-2222-4222-8222-222222222222' };
  } else if (route === '/' + proposal.proposalId + '/complete') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { status } = JSON.parse(body);
    calls.push(status);
    proposal.status = status;
    reply = { proposal };
  } else if (route === '/' + proposal.proposalId + '/reject') {
    calls.push('reject');
    proposal.status = 'REJECTED';
    reply = { proposal };
  } else { calls.push('unexpected'); res.writeHead(400); }
  res.end(JSON.stringify({ protocolVersion: 1, ...reply }));
});

async function waitFor(name, read) {
  for (let i = 0; i < 200; i++) {
    const value = read();
    if (value) return value;
    await sleep(50);
  }
  throw Error(name);
}

async function exercise(app) {
  if (app.vault.adapter.basePath !== '/tmp/vault') throw Error('isolation');
  const id = 'ai-knowledge-hub', command = id + ':review-ai-change-proposals';
  const plugin = await waitFor('command', () => app.commands.commands[command] && app.plugins.plugins[id]);
  report.plugin = plugin.manifest.version;
  report.pluginId = plugin.manifest.id;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  Object.assign(plugin.settings.companion, { enabled: true, token: 'fixture', endpoint: 'http://127.0.0.1:' + server.address().port });
  for (const method of ['process', 'modify', 'modifyBinary', 'create', 'delete', 'trash', 'rename', 'append']) {
    const original = app.vault[method];
    app.vault[method] = function (file, ...args) {
      const path = typeof file === 'string' ? file : file.path;
      if (path !== proposal.path && path !== 'Neighbor.md') return original.call(this, file, ...args);
      const event = { path, method, completed: false };
      writes.push(event);
      const result = original.call(this, file, ...args);
      Promise.resolve(result).then(() => { event.completed = true; }, () => {});
      return result;
    };
  }
  const record = name => {
    const disk = path => hash(fs.readFileSync('/tmp/vault/' + path));
    report.steps[name] = { calls: [...calls], writes: writes.map(w => ({ ...w })), target: disk(proposal.path),
      status: proposal.status, visible: document.querySelector('.ai-proposal-detail-header .ai-proposal-status')?.textContent,
      neighbor: disk('Neighbor.md'), diff: [...document.querySelectorAll('.ai-proposal-line-text')].map(e => e.textContent) };
  };
  const button = text => waitFor(text, () => [...document.querySelectorAll('.ai-proposal-shell button')]
    .find(el => el.textContent === text && !el.disabled && el.getClientRects().length));
  async function preview() {
    app.commands.executeCommandById(command);
    (await button('Review')).click();
    await button('Approve');
  }
  record('start');
  await preview();
  record('preview');
  if (conflict) {
    fs.writeFileSync('/tmp/vault/Target.md', '# Plan\nexternal edit\n');
    record('external');
  } else {
    (await button('Close')).click();
    await waitFor('close', () => !document.querySelector('.ai-proposal-shell'));
    record('cancel');
    await preview();
    record('reopen');
  }
  const approve = await button('Approve');
  for (let i = 0; i < (conflict ? 2 : 1); i++) {
    report.approveClicks++;
    approve.click();
  }
  report.outcome = await waitFor('outcome', () => document.querySelector('.ai-proposal-message strong')?.textContent);
  record('approved');
}

module.exports = class extends Plugin {
  onload() {
    this.app.workspace.onLayoutReady(async () => {
      try { await exercise(this.app); }
      catch (err) { report.error = err.message; }
      finally {
        server.close();
        fs.writeFileSync('/tmp/native.json', JSON.stringify(report));
        window.close();
      }
    });
  }
};
