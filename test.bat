@echo off
setlocal
cd /d "%~dp0"
if not exist build\classes mkdir build\classes
if not exist build\test-classes mkdir build\test-classes
javac --release 17 -encoding UTF-8 -cp "lib/*" -d build/classes src/main/java/giants/*.java
if errorlevel 1 exit /b 1
javac --release 17 -encoding UTF-8 -cp "build/classes;lib/*" -d build/test-classes src/test/java/giants/*.java
if errorlevel 1 exit /b 1
java -cp "build/classes;build/test-classes;lib/*" giants.ProjectTests
