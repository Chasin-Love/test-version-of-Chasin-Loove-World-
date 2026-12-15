import { spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';

const TERMINATION_GRACE_MS = 1_000;

/**
 * Stop a helper process and every child it started.
 *
 * POSIX callers must spawn the process with `detached: true` so its PID is
 * also the process-group ID. Windows uses taskkill's native tree operation.
 */

/* --------------------- descendant enumeration (R109) ---------------------- */

function childPidsOf(pid: number): number[] {
  const out: number[] = [];
  for (const [p, pp] of procTable()) {
    if (pp === pid) out.push(p);
  }
  return out;
}

/* One /proc walk per teardown: read every process's ppid and signal-group
   membership. On restricted runtimes where group signals are swallowed, the
   enumeration below is what actually ends the tree, so it must see members
   even after their parent has become a zombie. */
const signalGroups = new Map<number, number>();
const states = new Map<number, string>();

function procTable(): Array<[number, number]> {
  const rows: Array<[number, number]> = [];
  try {
    for (const entry of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      const pid = Number(entry);
      try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
        const close = stat.lastIndexOf(')');
        if (close < 0) continue;
        const rest = stat.slice(close + 2).split(' ');
        /* rest[0] state, rest[1] ppid, rest[2] pgrp */
        const ppid = Number(rest[1]);
        const pgrp = Number(rest[2]);
        const state = rest[0];
        if (!Number.isFinite(ppid)) continue;
        if (Number.isFinite(pgrp)) signalGroups.set(pid, pgrp);
        rows.push([pid, ppid]);
        states.set(pid, state);
      } catch { /* raced with an exit; skip */ }
    }
  } catch { /* no /proc — nothing to enumerate */ }
  return rows;
}

function collectDescendantPids(pid: number): number[] {
  const seen = new Set<number>([pid]);
  const queue = [pid];
  const out: number[] = [];
  while (queue.length) {
    const next = queue.shift() as number;
    for (const c of childPidsOf(next)) {
      if (!seen.has(c)) {
        seen.add(c);
        queue.push(c);
        out.push(c);
      }
    }
  }
  return out;
}

function treeAlive(pid: number): boolean {
  /* A signal-0 probe can misreport here (restricted runtimes answer ESRCH
     for live processes they will still deliver real signals to), so liveness
     comes straight from the process table. */
  const live = new Set(
    procTable()
      .filter(([p]) => {
        const st = states.get(p);
        return st !== 'Z' && st !== 'X';
      })
      .map(([p]) => p),
  );
  const members = new Set<number>([pid, ...collectDescendantPids(pid)]);
  for (const [member, group] of signalGroups) {
    if (group === pid) members.add(member);
  }
  for (const target of members) {
    if (live.has(target)) return true;
  }
  return false;
}

export async function terminateProcessTree(child: ChildProcess | null | undefined): Promise<void> {
  const pid = child?.pid;
  if (!pid) return;

  if (process.platform === 'win32') {
    const result = spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5_000,
    });
    if (result.error || result.status !== 0) {
      /* If tree enumeration is denied or taskkill itself is unavailable, do
         not leave the direct server wrapper running. The caller still uses a
         detached process group on POSIX, where the full descendant fallback
         is available without Windows process-tree privileges. */
      try { child?.kill('SIGTERM'); } catch { /* already exited */ }
    }
    return;
  }

  let groupSignaled = false;
  try {
    process.kill(-pid, 'SIGTERM');
    groupSignaled = true;
  } catch { /* fall through: no signal reached the group */ }

  /* R109 — restricted sandboxes (gVisor-class) accept the negative-pid call
     yet deliver it to the wrapper alone: the wrapper dies, the descendants
     it spawned keep running, and the "isolated POSIX group" contract leaks.
     The sweep below therefore runs in every case: it is free when the group
     signal already did the job, and it is what finishes the tree when it
     didn't. */
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, TERMINATION_GRACE_MS);
    child?.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });

  signalGroups.clear();
  procTable();
  const mine = new Set<number>([pid, ...collectDescendantPids(pid)]);
  for (const [member, group] of signalGroups) {
    if (group === pid) mine.add(member);
  }
  mine.delete(pid);

  const live = new Set(
    procTable()
      .filter(([p]) => {
        const st = states.get(p);
        return st !== 'Z' && st !== 'X';
      })
      .map(([p]) => p),
  );
  const targets = [...mine].filter((t) => live.has(t));
  for (const target of targets) {
    try { process.kill(target, 'SIGTERM'); } catch { /* already exited */ }
  }
  if (targets.length) {
    await new Promise((resolve) => setTimeout(resolve, groupSignaled ? 150 : TERMINATION_GRACE_MS));
    const stillLive = new Set(procTable().map(([p]) => p));
    for (const target of targets) {
      if (stillLive.has(target)) {
        try { process.kill(target, 'SIGKILL'); } catch { /* already exited */ }
      }
    }
  }
  try { process.kill(-pid, 'SIGKILL'); } catch { /* group already exited */ }
}
