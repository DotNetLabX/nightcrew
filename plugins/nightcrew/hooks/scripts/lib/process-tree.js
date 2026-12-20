'use strict';
/**
 * Ends a Windows process tree from a process snapshot, for where `taskkill` cannot: inside a Codex Windows sandbox
 * `taskkill`, `tasklist` and every WMI read answer "Access denied", while the snapshot, OpenProcess and
 * TerminateProcess still work for the sandbox user's own processes. Compiling the snapshot type writes to TEMP, so
 * it works only where TEMP is writable.
 *
 * `stopTreeSync(pid, timeoutMs)` and `stopTree(pid, timeoutMs)` return true only when the root was still running
 * and every process found under it, pass after pass, has ended. A root already gone returns false: what it started
 * can no longer be found from it. A timeout of zero or less returns false without starting anything.
 */

const path = require('path');
const { spawn, spawnSync } = require('child_process');

// Handles stay open across passes so a process id cannot be reused by an unrelated process between them; a child
// counts only where its parent id is a held process created before it.
const STOP_SCRIPT = String.raw`
if (-not (Get-Process -Id $root -ErrorAction SilentlyContinue)) { exit 1 }
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class NightcrewProcessTree {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Entry {
    public uint size, usage, pid;
    public IntPtr heap;
    public uint module, threads, parent;
    public int priority;
    public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInfo {
    public int exitStatus;
    public IntPtr peb, affinity;
    public int basePriority;
    public UIntPtr pid, parent;
  }

  sealed class HeldProcess {
    public readonly uint Id;
    public readonly IntPtr Handle;
    public readonly long Created;

    public HeldProcess(uint id, IntPtr handle, long created) {
      Id = id;
      Handle = handle;
      Created = created;
    }
  }

  const uint SnapshotProcesses = 2;
  const uint StopAccess = 0x0001 | 0x1000 | 0x00100000;
  const int NoMoreFiles = 18;
  const int InvalidParameter = 87;

  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)] static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)] static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int kind, out ProcessInfo info, int size, out int returned);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

  static Dictionary<uint, List<uint>> Snapshot() {
    IntPtr snapshot = CreateToolhelp32Snapshot(SnapshotProcesses, 0);
    if (snapshot == new IntPtr(-1)) return null;
    try {
      var children = new Dictionary<uint, List<uint>>();
      Entry entry = new Entry();
      entry.size = (uint)Marshal.SizeOf(typeof(Entry));
      if (!Process32FirstW(snapshot, ref entry)) return null;
      do {
        List<uint> siblings;
        if (!children.TryGetValue(entry.parent, out siblings)) {
          siblings = new List<uint>();
          children.Add(entry.parent, siblings);
        }
        siblings.Add(entry.pid);
      } while (Process32NextW(snapshot, ref entry));
      return Marshal.GetLastWin32Error() == NoMoreFiles ? children : null;
    } finally {
      CloseHandle(snapshot);
    }
  }

  static bool CreationTime(IntPtr handle, out long created) {
    long exited, kernel, user;
    return GetProcessTimes(handle, out created, out exited, out kernel, out user);
  }

  static bool HoldChild(uint id, HeldProcess parent, List<HeldProcess> held, HashSet<uint> seen) {
    IntPtr handle = OpenProcess(StopAccess, false, id);
    if (handle == IntPtr.Zero) return Marshal.GetLastWin32Error() == InvalidParameter;
    bool keep = false;
    try {
      long created;
      ProcessInfo info;
      int returned;
      if (!CreationTime(handle, out created) ||
          NtQueryInformationProcess(handle, 0, out info, Marshal.SizeOf(typeof(ProcessInfo)), out returned) != 0) return false;
      if (info.parent.ToUInt64() != parent.Id || created < parent.Created) return true;
      held.Add(new HeldProcess(id, handle, created));
      seen.Add(id);
      keep = true;
      return true;
    } finally {
      if (!keep) CloseHandle(handle);
    }
  }

  public static bool Stop(uint root) {
    IntPtr rootHandle = OpenProcess(StopAccess, false, root);
    if (rootHandle == IntPtr.Zero) return false;
    var held = new List<HeldProcess>();
    try {
      long rootCreated;
      if (!CreationTime(rootHandle, out rootCreated)) return false;
      held.Add(new HeldProcess(root, rootHandle, rootCreated));
      var seen = new HashSet<uint> { root };
      bool complete = true;
      int nextToStop = 0;
      for (int pass = 0; pass < 6; pass++) {
        var children = Snapshot();
        if (children == null) return false;
        for (int i = 0; i < held.Count; i++) {
          List<uint> ids;
          if (!children.TryGetValue(held[i].Id, out ids)) continue;
          foreach (uint id in ids) {
            if (!seen.Contains(id) && !HoldChild(id, held[i], held, seen)) complete = false;
          }
        }
        if (held.Count == nextToStop) return complete;
        for (int i = nextToStop; i < held.Count; i++) TerminateProcess(held[i].Handle, 1);
        for (int i = nextToStop; i < held.Count; i++) {
          if (WaitForSingleObject(held[i].Handle, 1000) != 0) complete = false;
        }
        nextToStop = held.Count;
      }
      return false;
    } finally {
      foreach (HeldProcess process in held) {
        if (process.Handle != rootHandle) CloseHandle(process.Handle);
      }
      CloseHandle(rootHandle);
    }
  }
}
'@
if ([NightcrewProcessTree]::Stop([uint32]$root)) { exit 0 } else { exit 1 }
`;

function powershell(env = process.env) {
  return env.SystemRoot ? path.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe';
}

function stopArgs(pid) {
  const script = `$root = ${Number(pid)}\n${STOP_SCRIPT}`;
  return ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
}

function running(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
}

const usable = (pid, timeoutMs) => Number.isInteger(Number(pid)) && Number(pid) > 0 && timeoutMs > 0 && running(Number(pid));

function stopTreeSync(pid, timeoutMs) {
  if (!usable(pid, timeoutMs)) return false;
  const res = spawnSync(powershell(), stopArgs(pid), { stdio: 'ignore', windowsHide: true, timeout: timeoutMs, killSignal: 'SIGKILL' });
  return Boolean(res && !res.error && res.status === 0);
}

function stopTree(pid, timeoutMs) {
  if (!usable(pid, timeoutMs)) return Promise.resolve(false);
  return new Promise((resolve) => {
    let child;
    try { child = spawn(powershell(), stopArgs(pid), { stdio: 'ignore', windowsHide: true }); } catch { resolve(false); return; }
    const timer = setTimeout(() => {
      resolve(false);
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      child.unref();
    }, timeoutMs);
    const done = (ended) => { clearTimeout(timer); resolve(ended); };
    child.once('error', () => done(false));
    child.once('exit', (status) => done(status === 0));
  });
}

module.exports = { stopTree, stopTreeSync, stopArgs };
