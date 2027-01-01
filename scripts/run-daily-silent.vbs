Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\gajanan.bankar\Documents\LinkedinAppTest"
WshShell.Run "cmd /c npx tsx src/cli.ts daily --max-apply 25 --skip-manual > data\daily-log.txt 2>&1", 0, False
