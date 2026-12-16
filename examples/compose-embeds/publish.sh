#!/bin/sh
#
# Build the compose-embeds Wasm app and publish the output to the docs assets folder:
#   <repo-root>/assets/multiplatform/compose-embeds/
#
# The folder is generated content: it is git-ignored and should not be committed.
#
# The script is self-contained: on first use it downloads the Kotlin CLI wrapper
# (pinned version + checksum) into .tools/, and the wrapper then downloads the
# toolchain distribution and its JRE into .tools/cache/ (KOTLIN_CLI_BOOTSTRAP_CACHE_DIR).
# Dependency and JDK caches still live in the per-user cache dir
# (~/Library/Caches/JetBrains/Kotlin on macOS), same idea as ~/.gradle for Gradle.
#
# Override the destination with: PUBLISH_DEST=/some/path sh publish.sh
# Upgrade the toolchain: bump kotlin_cli_version and kotlin_cli_wrapper_sha256
# (checksums are printed by the official installer: https://kotl.in/install.sh).

set -eu

project_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)

kotlin_cli_version="0.15.0"
kotlin_cli_wrapper_url="https://packages.jetbrains.team/maven/p/amper/amper/org/jetbrains/kotlin/kotlin-cli/$kotlin_cli_version/kotlin-cli-$kotlin_cli_version-wrapper"
kotlin_cli_wrapper_sha256="b99647a39578d20ba932cc53d19523ee0a398bb9333f0faa4906c00fb58ef136"

tools_dir="$project_dir/.tools"
kotlin_cmd="$tools_dir/kotlin"

dist="$project_dir/build/tasks/_web_buildWasmJsAppWasmJsRelease"
dest="${PUBLISH_DEST:-$project_dir/../../assets/multiplatform/compose-embeds}"

if [ ! -x "$kotlin_cmd" ]; then
    echo "Downloading Kotlin CLI v$kotlin_cli_version to $kotlin_cmd ..."
    mkdir -p "$tools_dir"
    temp_file="$kotlin_cmd.tmp.$$"
    if command -v curl >/dev/null 2>&1; then
        curl --silent --show-error -L --fail --retry 5 --connect-timeout 30 --output "$temp_file" "$kotlin_cli_wrapper_url"
    else
        wget -nv --tries=5 --connect-timeout=30 -O "$temp_file" "$kotlin_cli_wrapper_url"
    fi
    if command -v shasum >/dev/null 2>&1; then
        echo "$kotlin_cli_wrapper_sha256 *$temp_file" | shasum -a 256 --status -c
    else
        echo "$kotlin_cli_wrapper_sha256 *$temp_file" | sha256sum -w -c >/dev/null 2>&1
    fi
    mv "$temp_file" "$kotlin_cmd"
    chmod +x "$kotlin_cmd"
fi

# Keep the toolchain distribution and its JRE inside the project folder,
# unless the caller (e.g. CI) has already pointed the cache at a persistent location.
export KOTLIN_CLI_BOOTSTRAP_CACHE_DIR="${KOTLIN_CLI_BOOTSTRAP_CACHE_DIR:-$tools_dir/cache}"

"$kotlin_cmd" build --project-dir="$project_dir" -m web -v release

if [ ! -f "$dist/index.html" ]; then
    echo "ERROR: expected build output not found: $dist" >&2
    echo "       the layout of build/tasks/ may have changed in Kotlin Toolchain v$kotlin_cli_version" >&2
    exit 1
fi

rm -rf "$dest"
mkdir -p "$dest"
cp -R "$dist/." "$dest/"

echo "Published to $dest"
