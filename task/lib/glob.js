import fs from 'node:fs';
import path from 'node:path';

/**
 * Return the files (not directories) matching a glob pattern, relative to cwd
 *
 * @param {string} pattern
 * @param {string} cwd
 * @returns {string[]}
 */
export function globFiles(pattern, cwd) {
    return fs.globSync(pattern, { cwd, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(cwd, path.join(entry.parentPath, entry.name)));
}
