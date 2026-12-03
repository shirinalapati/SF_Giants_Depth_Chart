#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build/classes
javac --release 17 -encoding UTF-8 -cp 'lib/*' -d build/classes src/main/java/giants/*.java
exec java -cp 'build/classes:lib/*' giants.App "$@"
