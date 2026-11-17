import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Object storage abstraction. Keys are generated server-side only ("projects/<uuid>/assets/<uuid>/original.mp4").
 * The local implementation maps keys under one root and refuses anything that would escape it.
 * shortcut: local disk only; an S3 adapter implementing this interface is needed for multi-host deployment.
 */
export interface Storage {
  /** Absolute local path for a key (local adapter) — media tools need a file path. */
  pathFor(key: string): string;
  putFile(key: string, fromPath: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  remove(prefix: string): Promise<void>;
  root: string;
}

const KEY = /^[a-z0-9/_.-]+$/;

export function localStorage(root: string): Storage {
  fs.mkdirSync(root, { recursive: true });
  const pathFor = (key: string) => {
    if (!KEY.test(key) || key.includes('..') || key.startsWith('/')) throw new Error(`Invalid storage key`);
    const p = path.resolve(root, key);
    if (!p.startsWith(path.resolve(root) + path.sep)) throw new Error('Storage key escapes root');
    return p;
  };
  return {
    root,
    pathFor,
    async putFile(key, fromPath) {
      const dest = pathFor(key);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      try {
        await fsp.rename(fromPath, dest);
      } catch {
        await fsp.copyFile(fromPath, dest); // cross-device
        await fsp.rm(fromPath, { force: true });
      }
    },
    async exists(key) {
      try {
        await fsp.access(pathFor(key));
        return true;
      } catch {
        return false;
      }
    },
    async remove(prefix) {
      await fsp.rm(pathFor(prefix), { recursive: true, force: true });
    },
  };
}

export const assetKey = (projectId: string, assetId: string, file: string) => `projects/${projectId}/assets/${assetId}/${file}`;
export const exportKey = (projectId: string, exportId: string) => `projects/${projectId}/exports/${exportId}.mp4`;
