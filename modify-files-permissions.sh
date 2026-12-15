#!/usr/bin/env bash

set -euo pipefail
shopt -s inherit_errexit

SCRIPT_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"

# Constants/Variables

# Entries use 'octal-mode:file-path', relative to this script.
CUSTOM_FILE_PERMISSIONS=(
    # '700:tools/my-command'
    '700:scripts/sync-peer-dependencies-meta.ts'
)

# Paths relative to this script; a directory excludes its entire subtree. Git-ignored paths are always excluded.
CUSTOM_IGNORED_PATHS=(
    # 'shared-data/'
)

# Functions
is_custom_ignored() {
    local ignored

    for ignored in "${CUSTOM_IGNORED_PATHS[@]}"; do
        ignored="${ignored#./}"
        ignored="${ignored%/}"
        if [[ "$1" == "${ignored}" || "$1" == "${ignored}/"* ]]; then
            return 0
        fi
    done

    return 1
}

# Usage: add_parent_dirs PATH
add_parent_dirs() {
    local dir="$1"

    while [[ "${dir}" == */* ]]; do
        dir="${dir%/*}"
        if [[ -n "${repo_dirs["${dir}"]+x}" ]]; then
            return
        fi

        repo_dirs["${dir}"]=1
    done
}

# Usage: chmod_all MODE PATH...
# xargs splits the list so a large repository stays under ARG_MAX.
chmod_all() {
    local mode="$1"

    shift
    if (($# > 0)); then
        printf '%s\0' "$@" | xargs -0 chmod -- "${mode}"
    fi
}

# Run
declare -A custom_modes=()
for entry in "${CUSTOM_FILE_PERMISSIONS[@]}"; do
    mode="${entry%%:*}"
    path="${entry#*:}"
    if [[ "${entry}" != *:* || ! "${mode}" =~ ^[0-7]{3,4}$ || -z "${path}" || "${mode: -1}" == [2367] ]]; then
        printf 'Invalid or world-writable custom file permission: %s\n' "${entry}" >&2
        exit 1
    fi

    custom_modes["${path#./}"]="${mode}"
done

# A file, not a process substitution, so a git failure stops the script.
path_list="$(mktemp)"
trap 'rm -f -- "${path_list}"' EXIT
git ls-files -z --cached --others --exclude-standard >"${path_list}"

# Git does not list paths beneath symlinks, submodules, or nested repositories.
declare -A repo_dirs=(['.']=1)
private_files=()
script_files=()
while IFS= read -r -d '' path; do
    # Untracked nested repositories are listed with a trailing slash.
    path="${path%/}"
    # A missing path is a deleted tracked file.
    if [[ ! -e "${path}" && ! -L "${path}" ]] || is_custom_ignored "${path}"; then
        continue
    fi

    add_parent_dirs "${path}"
    # Symlinks would chmod their targets. Directories are submodules or nested repositories, which manage their own files.
    if [[ -L "${path}" || -d "${path}" ]]; then
        continue
    fi

    if [[ -n "${custom_modes["${path}"]+x}" ]]; then
        chmod -- "${custom_modes["${path}"]}" "${path}"
    elif [[ "${path}" == *.sh ]]; then
        script_files+=("${path}")
    else
        private_files+=("${path}")
    fi
done <"${path_list}"

git config --replace-all core.filemode true
chmod_all 700 "${!repo_dirs[@]}"
chmod_all 700 "${script_files[@]}"
chmod_all 600 "${private_files[@]}"
