@echo off
REM Daily job application pipeline — runs every morning
REM Covers: Playwright, Selenium+Java, API Automation jobs
REM Sources: Naukri + Indeed
REM
REM Schedule in Windows Task Scheduler for 9:00 AM daily
REM IMPORTANT: Run "npx tsx src/cli.ts auth login" if session expires (~48h)

cd /d "C:\Users\gajanan.bankar\Documents\LinkedinAppTest"

echo ============================================
echo  DAILY JOB APPLICATION - %date% %time%
echo  Targeting: Playwright, Selenium+Java, API
echo  Sources: Naukri + Indeed
echo ============================================

npx tsx src/cli.ts daily --max-apply 25

echo.
echo ============================================
echo  PIPELINE COMPLETE
echo ============================================
npx tsx src/cli.ts track stats
pause
