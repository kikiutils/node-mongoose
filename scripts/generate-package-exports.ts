import { execFileSync } from 'node:child_process';
import {
    mkdir,
    mkdtemp,
    rm,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
    join,
    relative,
} from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    objectEntries,
    objectKeys,
    objectValues,
} from 'ts-extras';
import type { UserConfig } from 'tsdown';

type CustomExports = Extract<NonNullable<ExportsOptions['customExports']>, (...args: never[]) => unknown>;
type ExportsOptions = Extract<NonNullable<UserConfig['exports']>, { customExports?: unknown }>;
type ExportTarget = null | string | TypesOnlyExportTarget;

interface TypesOnlyExportTarget {
    default: null;
    types: string;
}

const notExportedErrorCode = 'ERR_PACKAGE_PATH_NOT_EXPORTED';
const probePackageName = 'package-exports-probe';
const typesOnlyPathPattern = /(?:^|\/)types(?:\/|$)/;

/**
 * First-level wildcards restore TypeScript completions for nested subpaths (microsoft/TypeScript#57313).
 * TypeScript may still suggest subpaths blocked with `null`.
 */
export const generatePackageExports: CustomExports = async (exports, { chunks }) => {
    const modules = new Set<string>();
    for (const chunk of objectValues(chunks).flat()) {
        if (chunk.type !== 'chunk') continue;
        const fileName = chunk.fileName.replaceAll('\\', '/');
        const moduleName = fileName.replace(/\.(?:d\.ts|js)$/, '');
        if (moduleName === fileName) continue;
        modules.add(moduleName);
        if (fileName.endsWith('.js') && isTypesOnly(moduleName) && chunk.exports.length) {
            throw new Error(`Types-only module "${fileName}" must not have runtime exports: ${chunk.exports.join(', ')}`);
        }
    }

    const entryModulesBySubpath = new Map<string, string>();
    for (const [key, value] of objectEntries(exports)) {
        if (key === './package.json') continue;
        const moduleName = typeof value === 'string' ? value.match(/^\.\/dist\/(.+)\.js$/)?.[1] : undefined;
        if (!moduleName) throw new Error(`Unsupported generated export "${key}": ${JSON.stringify(value)}`);
        entryModulesBySubpath.set(key === '.' ? '' : key.slice(2), moduleName);
    }

    const wildcardDirectories = new Set<string>();
    for (const subpath of entryModulesBySubpath.keys()) {
        const directory = getTopLevelDirectory(subpath);
        if (directory) wildcardDirectories.add(directory);
    }

    const generatedExports: Record<string, ExportTarget> = {};
    for (const directory of wildcardDirectories) generatedExports[`./${directory}/*`] = createExportTarget(`${directory}/*`);
    for (const [subpath, moduleName] of entryModulesBySubpath) {
        const directory = getTopLevelDirectory(subpath);
        const coveredByWildcard = directory
          && subpath === moduleName
          && isTypesOnly(subpath) === isTypesOnly(`${directory}/*`);

        if (!coveredByWildcard) generatedExports[subpath ? `./${subpath}` : '.'] = createExportTarget(moduleName);
    }

    const entrySubpaths = [...entryModulesBySubpath.keys()];
    for (const moduleName of modules) {
        const directory = getTopLevelDirectory(moduleName);
        if (directory === undefined || !wildcardDirectories.has(directory) || entryModulesBySubpath.has(moduleName)) continue;
        const segments = moduleName.split('/');
        let blockedKey = `./${moduleName}`;
        for (let index = 2; index < segments.length; index++) {
            const blockedDirectory = segments.slice(0, index).join('/');
            if (!entrySubpaths.some((subpath) => subpath.startsWith(`${blockedDirectory}/`))) {
                blockedKey = `./${blockedDirectory}/*`;
                break;
            }
        }

        generatedExports[blockedKey] = null;
    }

    // TypeScript uses the first matching key for auto-imports, so explicit subpaths precede wildcards.
    const getKeyGroup = (key: string) => {
        if (generatedExports[key] === null) return 2;
        return key.includes('*') ? 1 : 0;
    };

    const sortedExports: Record<string, ExportTarget> = {};
    objectKeys(generatedExports)
        .sort((a, b) => getKeyGroup(a) - getKeyGroup(b) || a.localeCompare(b))
        .forEach((key) => sortedExports[key] = generatedExports[key]!);

    if ('./package.json' in exports) sortedExports['./package.json'] = './package.json';
    await verifyExports(sortedExports, entryModulesBySubpath, modules);
    return sortedExports;
};

function createExportTarget(moduleName: string): ExportTarget {
    if (!isTypesOnly(moduleName)) return `./dist/${moduleName}.js`;
    return {
        types: `./dist/${moduleName}.d.ts`,
        default: null,
    };
}

function getTopLevelDirectory(path: string) {
    const separatorIndex = path.indexOf('/');
    return separatorIndex === -1 ? undefined : path.slice(0, separatorIndex);
}

function isTypesOnly(moduleName: string) {
    return typesOnlyPathPattern.test(moduleName);
}

async function verifyExports(
    exports: Record<string, ExportTarget>,
    entryModulesBySubpath: Map<string, string>,
    modules: Set<string>,
) {
    const subpaths = [...new Set(entryModulesBySubpath.keys()).union(modules)];

    const directory = await mkdtemp(join(tmpdir(), `${probePackageName}-`));
    try {
        const packageDirectory = join(directory, 'node_modules', probePackageName);
        await mkdir(packageDirectory, { recursive: true });
        await writeFile(
            join(packageDirectory, 'package.json'),
            JSON.stringify({
                exports,
                name: probePackageName,
                type: 'module',
            }),
        );

        const probePath = join(directory, 'probe.mjs');
        await writeFile(
            probePath,
            `
                import { readFileSync } from 'node:fs';

                const results = {};
                for (const specifier of JSON.parse(readFileSync(0, 'utf8'))) {
                    try {
                        results[specifier] = import.meta.resolve(specifier);
                    } catch (error) {
                        results[specifier] = error.code;
                    }
                }

                process.stdout.write(JSON.stringify(results));
            `,
        );

        const specifiers = subpaths.map((subpath) => subpath ? `${probePackageName}/${subpath}` : probePackageName);
        const resolve = (conditions: string[]) => {
            const output = execFileSync(
                process.execPath,
                [
                    // Otherwise Node resolves from the probe's real path (e.g. macOS /var -> /private/var), outside packageDirectory.
                    '--preserve-symlinks-main',
                    ...conditions.map((condition) => `--conditions=${condition}`),
                    probePath,
                ],
                { input: JSON.stringify(specifiers) },
            );

            const results = JSON.parse(output.toString()) as Record<string, string>;
            return specifiers.map((specifier) => {
                const result = results[specifier]!;
                return result.startsWith('file:') ? relative(packageDirectory, fileURLToPath(result)).replaceAll('\\', '/') : result;
            });
        };

        const errors: string[] = [];
        const runtimeResults = resolve([]);
        const typesResults = resolve(['types']);
        subpaths.forEach((subpath, index) => {
            const moduleName = entryModulesBySubpath.get(subpath);
            const typesOnly = moduleName !== undefined && isTypesOnly(moduleName);
            const expectedRuntime = moduleName === undefined || typesOnly ? notExportedErrorCode : `dist/${moduleName}.js`;
            const expectedTypes = typesOnly ? `dist/${moduleName}.d.ts` : expectedRuntime;
            const displayName = subpath ? `./${subpath}` : '.';
            if (runtimeResults[index] !== expectedRuntime) {
                errors.push(`${displayName} (runtime): expected ${expectedRuntime}, got ${runtimeResults[index]}`);
            }

            if (typesResults[index] !== expectedTypes) {
                errors.push(`${displayName} (types): expected ${expectedTypes}, got ${typesResults[index]}`);
            }
        });

        if (errors.length) throw new Error(`Generated package exports do not match the entries:\n${errors.join('\n')}`);
    } finally {
        await rm(
            directory,
            {
                force: true,
                recursive: true,
            },
        );
    }
}
