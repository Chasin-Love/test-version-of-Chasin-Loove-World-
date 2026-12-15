/* STATE — observable store core (R52: split out of the 1,785-line state.ts).
   Owns the single `state` binding (bound once by initState, mutated in place),
   the snapshot derivation, and the React subscription. Persistence lives in
   ./persist, mutations in ./actions; both read state via the live binding. */
import { useSyncExternalStore } from 'react';
import { REALITIES, getReality } from '../realities';
import type { GalaxyData } from '../realities/hierarchyTypes';
import type { VaultFile, TrashedFile, VfsState, VaultUser, VaultSecrets } from '../domain/vault';
import type { AuditEntry, GalaxyVaultBucket } from '../domain/universe';
import { createVfs, seedVfs } from '../vault';
import { VAULT_HOME_FOLDERS } from '../vault/storage/seeds';
import type { DiskSyncState, RealityBucket, UniverseState, CosmicBody, DiaryEntry } from '../domain/universe';


export const EMPTY_DISK_SYNC: DiskSyncState = {
  connected: false,
  lastSyncTime: 0,
  scanCount: 0,
  activeFolders: [],
  binDetails: [],
  operationsLog: [],
  pendingOps: 0,
  lastError: null,
};

export function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return (
      'id-' +
      Math.random().toString(36).slice(2) +
      Date.now().toString(36)
    );
  }
}

let descCache: { json: string; view: Record<string, string> } = { json: '{}', view: {} };
/* the one mutable root — bound exactly once by initState() */
export let state: UniverseState = { realities: {} } as unknown as UniverseState;
let snapshot: UniverseState = state;
export const listeners = new Set<() => void>();

/** Bind the real initial state (index.ts calls this once at boot). */
export function initState(initial: UniverseState): void {
  state = initial;
  snapshot = createSnapshot(state);
}
/** Recompute the snapshot from the current state (notify + persist use this). */
export function refreshSnapshot(): void { snapshot = createSnapshot(state); }
function getSnapshot(): UniverseState { return snapshot; }
/** Rebind the root (reset/import flows) — the only place state is reassigned. */
export function rebindState(next: UniverseState): void {
  state = next;
  snapshot = createSnapshot(state);
}

export function emptyBucket(): RealityBucket {
  return {
    bodies: [],
    entries: [],
    connections: [],
    vault: [],
    vaultTrash: [],
    efs: createVfs(),
  };
}

/** Lazy container materialization: a bucket for a reality with no stored
    content yet is seeded from its config's bodies/entries (the world cast it
    was forged with) and gets a FRESH EMPTY vault — realities are isolated by
    construction and new ones start with an empty black hole. R102: no
    phantom home — an absent id returns a transient empty bucket instead of
    conjuring a 'sol-prime' container for a reality that may not exist. */
export function ensureBucket(realityId: string | undefined): RealityBucket {
  const id = realityId;
  if (!id) return emptyBucket();
  if (!state.realities) state.realities = {};
  if (!state.realities[id]) {
    const cfg = REALITIES.find((r) => r.id === id) ?? state.customRealities?.find((r: any) => r.id === id);
    const efs = createVfs();
    /* every reality is born with the home folders of a fresh OS —
       a File Manager is a window onto storage, and storage should
       never open as an empty void */
    seedVfs(efs, VAULT_HOME_FOLDERS);
    state.realities[id] = {
      bodies: cfg ? cfg.bodies.map((b: CosmicBody) => ({ ...b })) : [],
      entries: cfg ? (cfg.entries ?? []).map((e: DiaryEntry) => ({ ...e })) : [],
      connections: [],
      vault: [],
      vaultTrash: [],
      efs,
    };
  }
  return state.realities[id];
}

/** The active reality's container — every action writes here. With no
    active reality (the empty multiverse) this is a transient bucket whose
    mutations are discarded — the multiverse picker owns the screen then. */
export function bucket(): RealityBucket {
  return state.activeRealityId ? ensureBucket(state.activeRealityId) : emptyBucket();
}

/* ---------------- galaxy-scoped vault (one galaxy = one user) ----------
   Every non-home galaxy owns a private vault world: files, trash,
   filesystem, accounts, key ring and audit log, stored under its
   reality's galaxyVaults map. The home galaxy keeps the reality's own
   container and the root accounts, so existing data stays exactly where
   it always lived. Two galaxies inside one reality never see each
   other's data. */

export function homeGalaxyIdOf(realityId: string | null | undefined): string | null {
  if (!realityId) return null;
  const roster =
    state.customGalaxies?.[realityId] ??
    getReality(realityId, state.customRealityDescriptions)?.galaxies ??
    [];
  return roster.find((g: GalaxyData) => g.isHomeGalaxy)?.id ?? null;
}

/** The galaxy that owns the vault right now: the entered galaxy, unless it
    is the home galaxy (the home keeps the reality's own vault). An id the
    roster no longer knows scopes nothing. */
export function vaultScopeGalaxyId(): string | null {
  const rid = state.activeRealityId;
  const gid = state.activeGalaxyId ?? null;
  if (!rid || !gid) return null;
  const roster =
    state.customGalaxies?.[rid] ??
    getReality(rid, state.customRealityDescriptions)?.galaxies ??
    [];
  const gal = roster.find((g: GalaxyData) => g.id === gid);
  if (!gal || gal.isHomeGalaxy) return null;
  return gid;
}

export function ensureGalaxyVault(realityId: string, galaxyId: string): GalaxyVaultBucket {
  const rb = ensureBucket(realityId);
  if (!rb.galaxyVaults) rb.galaxyVaults = {};
  let gv = rb.galaxyVaults[galaxyId];
  if (!gv) {
    const efs = createVfs();
    seedVfs(efs, VAULT_HOME_FOLDERS);
    gv = rb.galaxyVaults[galaxyId] = {
      vault: [], vaultTrash: [], users: [], secrets: null, audit: [], efs,
    };
  }
  return gv;
}

/** The vault domain's container for the CURRENT scope. Vault actions read
    and mutate this instead of the reality bucket. Reassignment of vault /
    vaultTrash must go through setScopeVault / setScopeTrash, never direct
    field writes on the returned object. */
export function vbucket(): RealityBucket {
  const gid = vaultScopeGalaxyId();
  if (!gid || !state.activeRealityId) return bucket();
  const gv = ensureGalaxyVault(state.activeRealityId, gid);
  return {
    bodies: [], entries: [], connections: [],
    vault: gv.vault, vaultTrash: gv.vaultTrash, efs: gv.efs,
  };
}

/* accounts / key-ring writers route to the active scope */
export function getScopeUsers(): VaultUser[] {
  const gid = vaultScopeGalaxyId();
  if (gid && state.activeRealityId) return ensureGalaxyVault(state.activeRealityId, gid).users;
  return state.vaultUsers;
}
export function setScopeUsers(users: VaultUser[]): void {
  const gid = vaultScopeGalaxyId();
  if (gid && state.activeRealityId) ensureGalaxyVault(state.activeRealityId, gid).users = users;
  else state.vaultUsers = users;
}
export function setScopeSecrets(sv: VaultSecrets | null): void {
  const gid = vaultScopeGalaxyId();
  if (gid && state.activeRealityId) ensureGalaxyVault(state.activeRealityId, gid).secrets = sv;
  else state.secrets = sv;
}
export function setScopeVault(files: VaultFile[]): void {
  const gid = vaultScopeGalaxyId();
  if (gid && state.activeRealityId) ensureGalaxyVault(state.activeRealityId, gid).vault = files;
  else bucket().vault = files;
}
export function setScopeTrash(trash: TrashedFile[]): void {
  const gid = vaultScopeGalaxyId();
  if (gid && state.activeRealityId) ensureGalaxyVault(state.activeRealityId, gid).vaultTrash = trash;
  else bucket().vaultTrash = trash;
}

export function createSnapshot(s: UniverseState): UniverseState {
  const active = (s.activeRealityId && s.realities?.[s.activeRealityId]) || emptyBucket();
  const descJson = JSON.stringify(s.customRealityDescriptions ?? {});
  if (descJson !== descCache.json) {
    descCache = { json: descJson, view: { ...(s.customRealityDescriptions ?? {}) } };
  }
  /* galaxy scope (one galaxy = one user): while a non-home galaxy is entered,
     the vault domain reads from that galaxy's own private container instead
     of the reality's, so its files, accounts and key ring are its alone. */
  const gid = s.activeGalaxyId && s.activeRealityId ? vaultScopeGalaxyId() : null;
  const gv = gid && s.activeRealityId ? ensureGalaxyVault(s.activeRealityId, gid) : null;
  return {
    ...s,
    /* derived views of the active reality's container — the whole app reads
       these and therefore only ever sees the active reality's world */
    bodies: [...active.bodies],
    entries: [...active.entries],
    connections: [...active.connections],
    vault: gv ? [...gv.vault] : [...active.vault],
    vaultTrash: gv ? [...gv.vaultTrash] : [...active.vaultTrash],
    efs: gv
      ? { ...gv.efs, nodes: { ...gv.efs.nodes }, shadows: [...gv.efs.shadows], super: { ...gv.efs.super } }
      : active.efs
      ? { ...active.efs, nodes: { ...active.efs.nodes }, shadows: [...active.efs.shadows], super: { ...active.efs.super } }
      : createVfs(),
    customRealityDescriptions: descCache.view,
    customRealities: s.customRealities ? [...s.customRealities] : [],
    deletedRealityIds: s.deletedRealityIds ? [...s.deletedRealityIds] : [],
    binRealities: s.binRealities ? [...s.binRealities] : [],
    customGalaxies: s.customGalaxies
      ? Object.fromEntries(Object.entries(s.customGalaxies).map(([k, v]) => [k, [...v]]))
      : {},
    customRealityMeta: s.customRealityMeta
      ? Object.fromEntries(Object.entries(s.customRealityMeta).map(([k, v]) => [k, { ...v }]))
      : {},
    realityFolders: { ...(s.realityFolders ?? {}) },
    diskSync: s.diskSync ?? EMPTY_DISK_SYNC,
    vaultUsers: gv ? [...gv.users] : [...s.vaultUsers],
    secrets: gv ? gv.secrets : (s.secrets ?? null),
    audit: gv ? [...gv.audit] : [...s.audit],
  };
}

export function getState(): UniverseState {
  return snapshot;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useUniverse(): UniverseState {
  return useSyncExternalStore(subscribe, getState, getState);
}
