@echo off
REM Daily job application pipeline
REM Schedule this in Windows Task Scheduler to run every morning
REM
REM IMPORTANT: Run "npx tsx src/cli.ts auth login" first to save your session
REM Sessions typically last 24-48 hours before needing refresh

cd /d "C:\Users\gajanan.bankar\Documents\LinkedinAppTest"

echo ============================================
echo  DAILY JOB APPLICATION - %date% %time%
echo ============================================

npx tsx src/cli.ts daily --max-apply 15

echo.
echo Pipeline complete. Check "npx tsx src/cli.ts track stats" for results.
pause
