@echo off
setlocal
cd /d "%~dp0"
if not exist build\classes mkdir build\classes
javac --release 17 -encoding UTF-8 -cp "lib/*" -d build/classes src/main/java/giants/*.java
if errorlevel 1 exit /b 1
java -cp "build/classes;lib/*" giants.App %*
