#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build/classes build/test-classes
javac --release 17 -encoding UTF-8 -cp 'lib/*' -d build/classes src/main/java/giants/*.java
javac --release 17 -encoding UTF-8 -cp 'build/classes:lib/*' -d build/test-classes src/test/java/giants/*.java
java -cp 'build/classes:build/test-classes:lib/*' giants.ProjectTests
