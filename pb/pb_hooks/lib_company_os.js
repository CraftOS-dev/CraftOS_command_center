/// <reference path="../pb_data/types.d.ts" />
/**
 * Company OS git-repo status helpers.
 *
 * The company OS GitHub repo (github.com/zfoong/CraftOS_company_OS) is cloned
 * into this app at <app>/data/company_os. These helpers read its git state so
 * the Command Center can show how in-sync the app's copy is with the remote.
 *
 * Read-only: `status(false)` never touches the network; `status(true)` runs a
 * single `git fetch` first so ahead/behind reflect the live remote.
 *
 * Goja note: route callbacks run in isolated pooled VMs and cannot see other
 * files' scope, so this module is require()d INSIDE each handler. It relies
 * only on the injected globals ($os, $filepath, toString).
 */

// <app>/data/company_os  (this file lives in <app>/pb/pb_hooks)
function repoPath() {
  return $filepath.join(__hooks, '..', '..', 'data', 'company_os');
}

// Run `git -C <repo> <args...>`; returns { ok, out } or { ok:false, err }.
// Never throws — a non-zero exit or missing binary is reported as ok:false.
function git(repo, args) {
  try {
    var argv = ['git', '-C', repo].concat(args);
    var cmd = $os.cmd.apply(null, argv);
    return { ok: true, out: toString(cmd.output()).replace(/\s+$/, '') };
  } catch (err) {
    return { ok: false, out: '', err: String((err && err.message) || err) };
  }
}

function status(fetchFirst) {
  var repo = repoPath();
  var s = {
    present: false,      // .git directory exists
    branch: null,
    commit: null,        // { sha, subject, date }
    dirty: false,
    dirtyCount: 0,
    ahead: 0,            // local commits not on the remote-tracking branch
    behind: 0,           // remote commits not in local
    hasUpstream: false,
    remote: null,
    fetched: false,      // whether a git fetch ran this call
    fetchError: null,
    error: null,         // git present-but-broken (e.g. git binary missing)
    checkedAt: new Date().toISOString(),
  };

  try { s.present = !!$os.stat(repo + '/.git'); } catch (e) { s.present = false; }
  if (!s.present) return s;

  if (fetchFirst) {
    var f = git(repo, ['fetch', 'origin', '--quiet']);
    s.fetched = f.ok;
    if (!f.ok) s.fetchError = f.err || 'fetch failed';
  }

  var br = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!br.ok) { s.error = br.err || 'git unavailable'; return s; }
  s.branch = br.out;

  var log = git(repo, ['log', '-1', '--format=%h%x1f%s%x1f%cI']);
  if (log.ok && log.out) {
    var p = log.out.split('');
    s.commit = { sha: p[0] || '', subject: p[1] || '', date: p[2] || '' };
  }

  var st = git(repo, ['status', '--porcelain']);
  if (st.ok) {
    var lines = st.out ? st.out.split('\n').filter(function (l) { return l.trim() !== ''; }) : [];
    s.dirtyCount = lines.length;
    s.dirty = lines.length > 0;
  }

  var ab = git(repo, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']);
  if (ab.ok && ab.out) {
    var parts = ab.out.split(/\s+/);
    s.hasUpstream = true;
    s.ahead = parseInt(parts[0], 10) || 0;
    s.behind = parseInt(parts[1], 10) || 0;
  }

  var rm = git(repo, ['remote', 'get-url', 'origin']);
  if (rm.ok && rm.out) s.remote = rm.out;

  return s;
}

// Full two-way sync (the Mission "sync" button): stage everything, commit,
// rebase onto the live remote, push. Every step is reported; the first
// failure stops the chain. A rebase conflict aborts the rebase so the repo is
// left exactly as it was, for manual resolution — this function never leaves
// the working tree mid-rebase.
function fullSync() {
  var repo = repoPath();
  var steps = [];
  var out = { ok: true, error: null, committed: false, pulled: 0, pushed: 0, steps: steps };

  function step(name, args) {
    var r = git(repo, args);
    steps.push({ name: name, ok: r.ok, out: String(r.out || r.err || '').slice(0, 400) });
    if (!r.ok) { out.ok = false; out.error = name + ' failed: ' + (r.err || 'git error'); }
    return r;
  }

  var present = false;
  try { present = !!$os.stat(repo + '/.git'); } catch (e) { present = false; }
  if (!present) { out.ok = false; out.error = 'company_os repo not present'; return out; }

  // Identity fallback so the commit never fails on a machine without git config.
  var idArgs = [];
  var ident = git(repo, ['config', 'user.email']);
  if (!ident.ok || !ident.out) {
    idArgs = ['-c', 'user.name=CraftOS Command Center', '-c', 'user.email=command-center@craftos.local'];
  }

  // 1) Stage + commit local changes (skipped when the tree is clean).
  var st0 = git(repo, ['status', '--porcelain']);
  var dirty = st0.ok && st0.out ? st0.out.split('\n').filter(function (l) { return l.trim() !== ''; }).length : 0;
  if (dirty > 0) {
    step('add', ['add', '-A']);
    if (!out.ok) return out;
    var msg = 'Command Center sync ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' (' + dirty + ' change' + (dirty === 1 ? '' : 's') + ')';
    step('commit', idArgs.concat(['commit', '-m', msg]));
    if (!out.ok) return out;
    out.committed = true;
  }

  // 2) Pull: fetch, then rebase local commits onto the remote branch.
  step('fetch', ['fetch', 'origin', '--quiet']);
  if (!out.ok) return out;
  var ab = git(repo, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']);
  var behind = 0;
  if (ab.ok && ab.out) behind = parseInt(ab.out.split(/\s+/)[1], 10) || 0;
  if (behind > 0) {
    var rb = git(repo, ['rebase', '@{u}']);
    steps.push({ name: 'pull (rebase)', ok: rb.ok, out: String(rb.out || rb.err || '').slice(0, 400) });
    if (!rb.ok) {
      git(repo, ['rebase', '--abort']);
      steps.push({ name: 'rebase --abort', ok: true, out: 'conflict — repo restored to its pre-pull state' });
      out.ok = false;
      out.error = 'Pull conflict: the remote and this copy changed the same files. Resolve it manually in data/company_os.';
      return out;
    }
    out.pulled = behind;
  }

  // 3) Push whatever is ahead (covers both the fresh commit and older ones).
  var ab2 = git(repo, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']);
  var ahead = 0;
  if (ab2.ok && ab2.out) ahead = parseInt(ab2.out.split(/\s+/)[0], 10) || 0;
  if (ahead > 0) {
    step('push', ['push', 'origin', 'HEAD']);
    if (!out.ok) return out;
    out.pushed = ahead;
  }
  return out;
}

module.exports = { status: status, repoPath: repoPath, fullSync: fullSync };
