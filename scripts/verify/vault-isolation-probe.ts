/* PROBE — one galaxy = one user: total vault isolation between galaxies.
   Drives the real store: enter galaxy A, stash files + accounts + key ring,
   enter galaxy B in the SAME reality, assert zero leak both ways, then the
   home galaxy keeps everything it always had. */
let failures = 0;
function check(name: string, ok: boolean, detail: unknown = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${ok ? '' : detail}`);
  if (!ok) failures++;
}

/* minimal localStorage shim so the store boots headless */
const mem: Record<string, string> = {};
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in mem ? mem[k] : null),
    setItem: (k: string, v: string) => { mem[k] = String(v); },
    removeItem: (k: string) => { delete mem[k]; },
    clear: () => { for (const kk in mem) delete mem[kk]; },
    key: (i: number) => Object.keys(mem)[i] ?? null,
    get length() { return Object.keys(mem).length; },
  };
}

/* destructure AFTER the index module has run initState — `state` is a
   module-level let that initState reassigns, so capture it live afterwards */
const storeMod: any = await import('../../src/state/store');
const { actions } = await import('../../src/state');
const { vbucket, ensureGalaxyVault, vaultScopeGalaxyId, homeGalaxyIdOf, getScopeUsers, bucket } = storeMod;
const state = storeMod.state;

/* headless bootstrap: seed a minimal universe + a fake galaxy roster
   (home + two others) into the real store */
const rid = state.activeRealityId || 'sol-prime';
state.activeRealityId = rid;
if (!state.realities) state.realities = {};
if (!Array.isArray((state as any).vaultUsers)) (state as any).vaultUsers = [];
if (!Array.isArray((state as any).audit)) (state as any).audit = [];
if ((state as any).secrets === undefined) (state as any).secrets = null;
if (!state.customGalaxies) state.customGalaxies = {};
state.customGalaxies[rid] = [
  { id: 'probe-gal-home', realityId: rid, name: 'Home Spiral', isHomeGalaxy: true, lineage: null },
  { id: 'probe-gal-a', realityId: rid, name: 'Galaxy A', isHomeGalaxy: false, lineage: null },
  { id: 'probe-gal-b', realityId: rid, name: 'Galaxy B', isHomeGalaxy: false, lineage: null },
] as any;
const roster = state.customGalaxies?.[rid] ?? getReality(rid, state.customRealityDescriptions)?.galaxies ?? [];
const home = roster.find((g: any) => g.isHomeGalaxy);
const others = roster.filter((g: any) => !g.isHomeGalaxy);
const galA = others[0];
const galB = others[1] ?? others[0];
check('roster has a home galaxy + two others', Boolean(home && galA && galB), `home=${home?.id} A=${galA?.id} B=${galB?.id}`);

const homeVaultLen = bucket().vault.length;
const homeUsersLen = state.vaultUsers.length;

/* ---- enter galaxy A ---- */
actions.setActiveGalaxyScope(galA.id);
check('scope resolves to galaxy A', vaultScopeGalaxyId() === galA.id, vaultScopeGalaxyId());
check('galaxy A vault starts EMPTY', vbucket().vault.length === 0, vbucket().vault.length);
check('galaxy A accounts start EMPTY', getScopeUsers().length === 0, getScopeUsers().length);
check('galaxy A key ring starts EMPTY', ensureGalaxyVault(rid, galA.id).secrets === null, String(ensureGalaxyVault(rid, galA.id).secrets));

/* stash a file, an account and a key ring in galaxy A */
vbucket().vault.push({
  id: 'probe-file-A', name: 'a-secret.txt', kind: 'document', mime: 'text/plain',
  size: 11, addedAt: Date.now(), realityId: rid,
} as any);
actions.addUser({ id: 'probe-user-A', name: 'galaxy A user', avatar: null, createdAt: 1, lastSeen: 1, salt: 'salt-a', verifier: 'ver-a' } as any);
actions.setSecrets({ iv: 'iv-a', data: 'data-a' } as any);
check('galaxy A holds its file', vbucket().vault.some((f) => f.id === 'probe-file-A'));
check('galaxy A holds its account', getScopeUsers().some((u) => u.id === 'probe-user-A'));
check('galaxy A key ring sealed', Boolean(ensureGalaxyVault(rid, galA.id).secrets) && ensureGalaxyVault(rid, galA.id).secrets.iv === 'iv-a');

/* ---- enter galaxy B in the SAME reality ---- */
actions.setActiveGalaxyScope(galB.id);
check('scope resolves to galaxy B', vaultScopeGalaxyId() === galB.id, vaultScopeGalaxyId());
check('NO LEAK: galaxy B cannot see A file', !vbucket().vault.some((f) => f.id === 'probe-file-A'), vbucket().vault.length);
check('NO LEAK: galaxy B cannot see A account', !getScopeUsers().some((u) => u.id === 'probe-user-A'), getScopeUsers().length);
check('NO LEAK: galaxy B key ring EMPTY', ensureGalaxyVault(rid, galB.id).secrets === null, String(ensureGalaxyVault(rid, galB.id).secrets));
check('NO LEAK: galaxy B audit log EMPTY', ensureGalaxyVault(rid, galB.id).audit.length === 0);

/* B stashes its own secret world */
vbucket().vault.push({ id: 'probe-file-B', name: 'b-secret.txt', kind: 'document', mime: 'text/plain', size: 11, addedAt: Date.now(), realityId: rid } as any);
actions.addUser({ id: 'probe-user-B', name: 'galaxy B user', avatar: null, createdAt: 2, lastSeen: 2, salt: 'salt-b', verifier: 'ver-b' } as any);

/* ---- back to galaxy A: its world is intact and untouched by B ---- */
actions.setActiveGalaxyScope(galA.id);
check('galaxy A file survives the visit', vbucket().vault.some((f) => f.id === 'probe-file-A'));
check('galaxy A account intact', getScopeUsers().some((u) => u.id === 'probe-user-A'));
check('galaxy A NEVER saw B file', !vbucket().vault.some((f) => f.id === 'probe-file-B'));
check('galaxy A NEVER saw B account', !getScopeUsers().some((u) => u.id === 'probe-user-B'));

/* ---- home galaxy: the reality's own long-lived vault ---- */
actions.setActiveGalaxyScope(home.id);
check('home galaxy scopes to the REALITY vault', vaultScopeGalaxyId() === null, vaultScopeGalaxyId());
check('home vault untouched by galaxies', bucket().vault.length === homeVaultLen, bucket().vault.length);
check('home accounts untouched', state.vaultUsers.length === homeUsersLen, state.vaultUsers.length);
check('home sees no galaxy file', !vbucket().vault.some((f) => f.id === 'probe-file-A') && !vbucket().vault.some((f) => f.id === 'probe-file-B'));

/* ---- back in the band: same as home ---- */
actions.setActiveGalaxyScope(null);
check('band scope = reality vault', vaultScopeGalaxyId() === null && bucket().vault.length === homeVaultLen);

/* ---- deletion carries the private world away ---- */
actions.deleteGalaxy(rid, galB.id);
check('dissolving galaxy B removes its private vault world', !state.realities?.[rid]?.galaxyVaults?.[galB.id]);
check('scope cleared after dissolution', state.activeGalaxyId !== galB.id);

console.log(failures === 0 ? '\n★ VAULT-ISOLATION PROBE GREEN — every galaxy is its own user.' : `\n● ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
