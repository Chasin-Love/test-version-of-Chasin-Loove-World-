/* STATE — actions/vault (R97): a domain of the single mutation
   surface — text extracted verbatim from the old actions.ts monolith. */
    import type { UniverseState } from '../../domain/universe';
    import type { VaultFile, VfsNode, FileVersion } from '../../domain/vault';
    import { VAULT_HOME_FOLDERS } from '../../vault/storage/seeds';
    import { state, vbucket, setScopeVault, setScopeTrash, newId } from '../store';
    import { efsAddFileNode, efsBump, efsChildren, efsMkdir, efsMove, efsNodeOf, efsPathString, efsRename, efsSubtreeIds, efsHeal, efsUniqueName, EFS_ROOT, seedVfs } from '../../vault';
  import { notify, audit, deleteUnreferencedPayloads } from './shared';

export const vaultActions = {
  /* --------------------- EFS — the Eventide Filesystem ------------------- */
  addVaultFiles(files: VaultFile[]) {
    const activeRid = state.activeRealityId ?? '';
    const stamped = files.map((f) => ({ ...f, realityId: f.realityId ?? activeRid }));
    stamped.forEach((f) => {
      if (!efsNodeOf(vbucket().efs, f)) {
        const parent = f.dirId && vbucket().efs.nodes[f.dirId] ? f.dirId : EFS_ROOT;
        efsAddFileNode(vbucket().efs, f.id, parent, f.name);
      }
    });
    vbucket().vault.push(...stamped);
    notify();
  },

  updateVaultFile(id: string, patch: Partial<VaultFile>) {
    const f = vbucket().vault.find((x) => x.id === id);
    if (f) {
      Object.assign(f, patch);
      notify();
    }
  },

  efsCreateFolder(parentId: string, name: string, color?: string): string | null {
    if (!vbucket().efs.nodes[parentId]) return null;
    const node = efsMkdir(vbucket().efs, parentId, name, color);
    audit(`[EFS] mkdir ${efsPathString(vbucket().efs, node.id)} · gen ${vbucket().efs.super.generation}`);
    notify();
    return node.id;
  },

  efsRenameNode(nodeId: string, name: string): boolean {
    const node = vbucket().efs.nodes[nodeId];
    if (!efsRename(vbucket().efs, nodeId, name)) return false;
    if (node?.type === 'file' && node.fileId) {
      const f = vbucket().vault.find((x) => x.id === node.fileId);
      if (f) f.name = node.name;
    }
    audit(`[EFS] rename → ${name}`);
    notify();
    return true;
  },

  efsSetDirColor(nodeId: string, color?: string) {
    const n = vbucket().efs.nodes[nodeId];
    if (!n) return;
    n.color = color;
    notify();
  },

  efsTogglePin(nodeId: string) {
    const n = vbucket().efs.nodes[nodeId];
    if (!n) return;
    n.pinned = !n.pinned;
    notify();
  },

  efsSetTags(nodeId: string, tags: string[]) {
    const n = vbucket().efs.nodes[nodeId];
    if (!n) return;
    n.tags = tags.length ? tags : undefined;
    notify();
  },

  efsMoveNodes(nodeIds: string[], destDirId: string): number {
    const moved = efsMove(vbucket().efs, nodeIds, destDirId);
    if (moved) {
      const nodeMap = vbucket().efs.nodes;
      vbucket().vault.forEach((f) => {
        const node = Object.values(nodeMap).find((n) => n.type === 'file' && n.fileId === f.id);
        if (node && node.parentId && f.dirId !== node.parentId) {
          f.dirId = node.parentId;
        }
      });
      audit(`[EFS] moved ${moved} node(s) · gen ${vbucket().efs.super.generation}`);
      notify();
    }
    return moved;
  },

  efsHealVault(): number {
    /* HOME-FOLDER GUARANTEE — vaults born before the fresh-OS seeding (or
       whose user deleted a home folder) get the structure back. Only fires
       when a home folder is genuinely absent, so user deletions of their own
       non-home folders are never undone. */
    const efs = vbucket().efs;
    const missing = VAULT_HOME_FOLDERS.filter((p) => {
      const name = p.split('/').filter(Boolean)[0];
      /* case-insensitive: the user's own 'Images' IS the home folder —
         never spawn a duplicate 'images (2)' beside it */
      return !Object.values(efs.nodes).some((n) => n.type === 'dir' && n.parentId === EFS_ROOT && n.name.toLowerCase() === name.toLowerCase());
    });
    if (missing.length) {
      seedVfs(efs, missing);
      audit(`[EFS] home folders restored: ${missing.map((m) => m.replace('/', '')).join(', ')}`);
      notify();
    }
    const healed = efsHeal(vbucket().efs, vbucket().vault);
    if (healed) {
      audit(`[EFS] healed ${healed} detached node(s)`);
      notify();
    }
    return healed;
  },

  /** Zero-copy CoW clone: new tree nodes + cloned records sharing payload ids.
   *  Returns the ids of the top-level nodes created in destDirId. */
  efsCopyNodes(nodeIds: string[], destDirId: string): string[] {
    if (!vbucket().efs.nodes[destDirId] || vbucket().efs.nodes[destDirId].type !== 'dir') return [];
    const created: string[] = [];
    const cloneFileInto = (srcNode: VfsNode, destParent: string): string | null => {
      const orig = srcNode.fileId ? vbucket().vault.find((f) => f.id === srcNode.fileId) : null;
      if (!orig) return null;
      const sharesPayload = !!orig.payloadRef;
      const clone: VaultFile = {
        ...orig,
        id: newId(),
        dirId: destParent,
        addedAt: Date.now(),
        versions: orig.versions ? JSON.parse(JSON.stringify(orig.versions)) : undefined,
        dedupOf: sharesPayload ? (orig.dedupOf ?? orig.id) : undefined,
      };
      vbucket().vault.push(clone);
      const node = efsAddFileNode(vbucket().efs, clone.id, destParent, srcNode.name);
      node.tags = srcNode.tags ? [...srcNode.tags] : undefined;
      return node.id;
    };
    const copyDir = (srcDirId: string, destParent: string, nameOverride?: string): string => {
      const src = vbucket().efs.nodes[srcDirId];
      if (!src) return '';
      const dirNode: VfsNode = {
        id: newId(),
        type: 'dir',
        name: efsUniqueName(vbucket().efs, destParent, nameOverride ?? src.name),
        parentId: destParent,
        createdAt: Date.now(),
        modifiedAt: Date.now(),
        color: src.color,
      };
      vbucket().efs.nodes[dirNode.id] = dirNode;
      const { dirs, fileIds } = efsChildren(vbucket().efs, srcDirId);
      fileIds.forEach((fid) => cloneFileInto(vbucket().efs.nodes[fid], dirNode.id));
      dirs.forEach((d) => copyDir(d.id, dirNode.id));
      return dirNode.id;
    };
    for (const id of nodeIds) {
      const n = vbucket().efs.nodes[id];
      if (!n || n.id === EFS_ROOT) continue;
      if (n.type === 'file') {
        const made = cloneFileInto(n, destDirId);
        if (made) created.push(made);
      } else {
        const made = copyDir(id, destDirId);
        if (made) created.push(made);
      }
    }
    if (created.length) {
      efsBump(vbucket().efs);
      audit(`[EFS] forked ${created.length} object(s) into ${efsPathString(vbucket().efs, destDirId)} · 0 payload bytes allocated`);
      notify();
    }
    return created;
  },

  /** Forks a directory in place — the reflink equivalent. Returns the new dir id. */
  efsForkDir(dirId: string): string | null {
    const src = vbucket().efs.nodes[dirId];
    if (!src || src.type !== 'dir' || dirId === EFS_ROOT) return null;
    const parent = src.parentId ?? EFS_ROOT;
    const made = this.efsCopyNodes([dirId], parent);
    if (made.length) {
      const node = vbucket().efs.nodes[made[0]];
      if (node) node.name = efsUniqueName(vbucket().efs, parent, `${src.name} fork`);
      audit(`[EFS] fork '${src.name}' → zero-copy CoW clone`);
      notify();
    }
    return made[0] ?? null;
  },

  /** Moves selection to trash (restorable): files + whole dir subtrees. */
  efsTrash(nodeIds: string[]) {
    const at = Date.now();
    const entries: UniverseState['vaultTrash'] = [];
    const doomedFiles = new Set<string>();
    const doomedNodes = new Set<string>();
    for (const id of nodeIds) {
      const n = vbucket().efs.nodes[id];
      if (!n || id === EFS_ROOT) continue;
      if (n.type === 'file' && n.fileId) {
        const f = vbucket().vault.find((x) => x.id === n.fileId);
        if (f) {
          entries.push({ item: f, deletedAt: at, fromDirId: n.parentId ?? EFS_ROOT, node: { ...n } });
          doomedFiles.add(f.id);
        }
        doomedNodes.add(id);
      } else if (n.type === 'dir') {
        const { dirIds, fileIds } = efsSubtreeIds(vbucket().efs, id);
        const dirNodes = dirIds.map((d) => ({ ...vbucket().efs.nodes[d] }));
        fileIds.forEach((fid) => {
          const node = vbucket().efs.nodes[fid];
          const f = node?.fileId ? vbucket().vault.find((x) => x.id === node.fileId) : null;
          if (f) {
            entries.push({
              item: f, deletedAt: at,
              fromDirId: node.parentId ?? EFS_ROOT,
              node: { ...node }, dirNodes, dirName: n.name,
            });
            doomedFiles.add(f.id);
          }
          doomedNodes.add(fid);
        });
        dirIds.forEach((d) => doomedNodes.add(d));
      }
    }
    if (!entries.length && !doomedNodes.size) return;
    setScopeTrash([...vbucket().vaultTrash, ...entries]);
    setScopeVault(vbucket().vault.filter((x) => !doomedFiles.has(x.id)));
    doomedNodes.forEach((id) => { delete vbucket().efs.nodes[id]; });
    efsBump(vbucket().efs);
    audit(`[EFS] trashed ${entries.length} object(s)`);
    notify();
  },

  /* ----------------------- The Void (Recycle Bin) ------------------------ */
  releaseVaultFile(id: string) {
    this.releaseVaultFiles([id]);
  },

  releaseVaultFiles(ids: string[]) {
    const set = new Set(ids);
    const at = Date.now();
    const released: UniverseState['vaultTrash'] = [];
    vbucket().vault.forEach((f) => {
      if (!set.has(f.id)) return;
      const node = efsNodeOf(vbucket().efs, f);
      released.push({
        item: f, deletedAt: at,
        fromDirId: node?.parentId ?? EFS_ROOT,
        node: node ? { ...node } : undefined,
      });
      if (node) delete vbucket().efs.nodes[node.id];
    });
    if (!released.length) return;
    setScopeTrash([...vbucket().vaultTrash, ...released]);
    setScopeVault(vbucket().vault.filter((x) => !set.has(x.id)));
    efsBump(vbucket().efs);
    notify();
  },

  restoreTrashed(id: string) {
    const t = vbucket().vaultTrash.find((x) => x.item.id === id);
    if (!t) return;
    /* bring back any trashed directory chain first, then the file's node */
    (t.dirNodes ?? []).forEach((d) => {
      if (!vbucket().efs.nodes[d.id]) vbucket().efs.nodes[d.id] = { ...d };
    });
    if (t.node && !vbucket().efs.nodes[t.node.id]) {
      vbucket().efs.nodes[t.node.id] = { ...t.node, parentId: t.fromDirId ?? EFS_ROOT };
    }
    setScopeTrash(vbucket().vaultTrash.filter((x) => x.item.id !== id));
    if (!vbucket().vault.some((x) => x.id === t.item.id)) setScopeVault([...vbucket().vault, t.item]);
    efsBump(vbucket().efs);
    audit(`[EFS] restored ${t.item.name}${t.dirName ? ` (from trashed dir '${t.dirName}')` : ''}`);
    notify();
  },

  purgeTrashed(id: string) {
    const removed = vbucket().vaultTrash.find((trash) => trash.item.id === id)?.item;
    setScopeTrash(vbucket().vaultTrash.filter((trash) => trash.item.id !== id));
    if (removed) deleteUnreferencedPayloads([removed]);
    notify();
  },

  purgeTrash() {
    const removed = vbucket().vaultTrash.map((trash) => trash.item);
    setScopeTrash([]);
    deleteUnreferencedPayloads(removed);
    notify();
  },

  /* --------------------------- Version Control --------------------------- */
  saveVersion(id: string, label?: string) {
    const f = vbucket().vault.find((x) => x.id === id);
    if (!f || f.content == null) return;
    const last = f.versions?.[f.versions.length - 1];
    if (last && last.content === f.content) return;
    const v: FileVersion = {
      id: newId(),
      savedAt: Date.now(),
      label: label ?? 'snapshot',
      size: f.content.length,
      content: f.content,
    };
    f.versions = [...(f.versions ?? []), v].slice(-10);
    notify();
  },

  /** Version snapshot from explicit text — works for payload-backed files
      whose VaultFile has no inline `content` (saveVersion skips those). */
  saveVersionContent(id: string, label: string, content: string) {
    const f = vbucket().vault.find((x) => x.id === id);
    if (!f || !content) return;
    const last = f.versions?.[f.versions.length - 1];
    if (last && last.content === content) return;
    const v: FileVersion = {
      id: newId(),
      savedAt: Date.now(),
      label,
      size: content.length,
      content,
    };
    f.versions = [...(f.versions ?? []), v].slice(-10);
    notify();
  },

  restoreVersion(id: string, versionId: string) {
    const f = vbucket().vault.find((x) => x.id === id);
    const v = f?.versions?.find((x) => x.id === versionId);
    if (!f || !v || v.content == null) return;
    if (f.content !== v.content) {
      this.saveVersion(id, 'before restore');
    }
    f.content = v.content;
    f.size = v.content.length;
    notify();
  },

};
