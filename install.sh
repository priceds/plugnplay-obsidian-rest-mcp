#!/bin/sh
set -eu
if [ "$#" -lt 1 ] || [ ! -d "$1/.obsidian" ]; then
    echo 'Usage: sh install.sh "<existing vault>" [--update] [--built]' >&2
    exit 1
fi
vault=$(cd "$1" && pwd -P)
shift
build=yes
update=no
for option in "$@"; do
    case "$option" in
        --built) build=no ;;
        --update) update=yes ;;
        *) echo "Unknown option: $option" >&2; exit 1 ;;
    esac
done
cd "$(dirname "$0")"
if [ "$build" = yes ]; then
    npm ci --ignore-scripts
    npm run build
fi
if [ "$update" = yes ]; then
    exec node scripts/install.mjs "$vault" --update
fi
exec node scripts/install.mjs "$vault"
