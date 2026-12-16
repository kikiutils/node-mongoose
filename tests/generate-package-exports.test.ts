import {
    mkdir,
    mkdtemp,
    rm,
    symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { objectEntries } from 'ts-extras';
import {
    describe,
    it,
    vi,
} from 'vitest';

import { generatePackageExports } from '../scripts/generate-package-exports';

type Context = Parameters<typeof generatePackageExports>[1];

function createChunk(fileName: string, exports: string[]) {
    return {
        exports,
        fileName,
        type: 'chunk',
    };
}

describe('generatePackageExports', () => {
    // Symlink creation needs extra privileges on Windows.
    it.skipIf(process.platform === 'win32')(
        'verifies exports when TMPDIR is a symlink',
        async ({ expect }) => {
            const directory = await mkdtemp(join(tmpdir(), 'symlinked-tmpdir-'));
            try {
                const realDirectory = join(directory, 'real');
                const linkedDirectory = join(directory, 'linked');
                await mkdir(realDirectory);
                await symlink('real', linkedDirectory);
                vi.stubEnv('TMPDIR', linkedDirectory);

                const exports = await generatePackageExports(
                    {
                        '.': './dist/index.js',
                        './utils/a': './dist/utils/a.js',
                        './package.json': './package.json',
                    },
                    {
                        chunks: {
                            es: [
                                createChunk('index.js', ['root']),
                                createChunk('index.d.ts', ['root']),
                                createChunk('utils/a.js', ['a']),
                                createChunk('utils/_internal/h.js', ['h']),
                            ],
                        },
                    } as unknown as Context,
                );

                expect(objectEntries(exports)).toEqual([
                    [
                        '.',
                        './dist/index.js',
                    ],
                    [
                        './utils/*',
                        './dist/utils/*.js',
                    ],
                    [
                        './utils/_internal/*',
                        null,
                    ],
                    [
                        './package.json',
                        './package.json',
                    ],
                ]);
            } finally {
                await rm(
                    directory,
                    {
                        force: true,
                        recursive: true,
                    },
                );
            }
        },
    );
});
