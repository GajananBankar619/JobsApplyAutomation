# Naukri Auto-Apply Tool — Setup & Usage Guide

## What This Tool Does

Automated job search and application tool that:
- Scrapes jobs from **Naukri** and **Indeed** (last 24 hours)
- Scores jobs against your skills using keyword matching
- **Auto-applies** to Naukri jobs (direct apply button)
- **Opens company-site redirect jobs** in your browser for manual apply
- **Sends personalized emails** with resume attached to jobs listing HR email
- Tracks all applications with stats dashboard
- Runs daily on a schedule

---

## Prerequisites

- **Node.js** (v18+)
- **Google Chrome** installed
- **Gmail App Password** (for email-apply feature)

---

## First-Time Setup

```powershell
# 1. Navigate to the project
cd C:\Users\gajanan.bankar\Documents\LinkedinAppTest

# 2. Install dependencies
npm install

# 3. Install Playwright Chromium
npx playwright install chromium

# 4. Create .env file for email feature (optional)
#    Go to https://myaccount.google.com/apppasswords
#    Generate an app password, then create .env:
notepad .env
#    Add these lines:
#    GMAIL_USER=your-email@gmail.com
#    GMAIL_APP_PASSWORD=your-16-char-app-password

# 5. Login to Naukri (opens browser, you login manually)
npx tsx src/cli.ts auth login
```

---

## Daily Workflow (One Command)

```powershell
npx tsx src/cli.ts daily
```

This runs the full pipeline:
1. Scrapes 13 searches across Naukri + Indeed (Playwright, Selenium, API, SDET)
2. Scores all jobs against your skill profile
3. Auto-applies to Naukri direct-apply jobs (up to 25)
4. Opens company-site redirect jobs in browser for manual apply
5. Sends personalized emails with resume to jobs with HR email addresses

---

## Individual Commands

### Scraping
```powershell
# Naukri — last 24 hours
npx tsx src/cli.ts scrape naukri -k "playwright SDET" -l "Pune" --recent --pages 3

# Indeed — last 24 hours
npx tsx src/cli.ts scrape indeed -k "selenium java automation" --recent --pages 2
```

### Matching
```powershell
# Score all scraped jobs against your skills
npx tsx src/cli.ts match --min-score 50
```

### Auto-Apply (Naukri)
```powershell
# Preview first (dry run)
npx tsx src/cli.ts apply --dry-run

# Actually apply
npx tsx src/cli.ts apply --live --max 15
```

### Manual Apply (Company Site Redirects)
```powershell
# Opens jobs in browser where you need to click through company form
npx tsx src/cli.ts manual-apply --min-score 70
```

### Email Apply
```powershell
# Sends personalized email with resume attached
npx tsx src/cli.ts email-apply --min-score 70
```

### Tracking
```powershell
# Dashboard stats
npx tsx src/cli.ts track stats

# List applied jobs
npx tsx src/cli.ts track list --status applied

# Export to CSV
npx tsx src/cli.ts track export --output jobs.csv
```

### Authentication
```powershell
# Login to Naukri (session expires every ~48 hours)
npx tsx src/cli.ts auth login
```

---

## Schedule Daily Run (Windows Task Scheduler)

Run this once in PowerShell as admin:

```powershell
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument '/c "C:\Users\gajanan.bankar\Documents\LinkedinAppTest\daily-apply.bat"' -WorkingDirectory "C:\Users\gajanan.bankar\Documents\LinkedinAppTest"
$trigger = New-ScheduledTaskTrigger -Daily -At 9:00AM
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName "NaukriDailyApply" -Action $action -Trigger $trigger -Settings $settings -Description "Daily job application pipeline"
```

---

## Customizing for a Different Person

### 1. Update config defaults
Edit `src/config/defaults.ts`:
- Change `name`, `experienceYears`
- Update `primarySkills` and `secondarySkills` arrays
- Update `preferredLocations` and `preferredRoles`
- Update `questionnaire.patterns` for CTC, notice period, experience

### 2. Update resume files
- Replace `Gajanan_Bankar_Resume.pdf` with your resume
- Edit `templates/resume-data.json` with your resume content
- Optionally create variant resumes in `data/resumes/`

### 3. Update email sender
Edit `src/commands/email-apply.ts`:
- Update the `generateEmail()` function with your name, skills, achievements
- Update contact details in the email signature

### 4. Update skill taxonomy (optional)
Edit `src/matcher/skillTaxonomy.ts` to add/remove skills relevant to your domain.

---

## Resumes Available

| Resume | Focus | File |
|--------|-------|------|
| Original | Playwright + TypeScript | `Gajanan_Bankar_Resume.pdf` |
| Selenium variant | Selenium + Java + TestNG | `data/resumes/Gajanan_Bankar_Resume_Selenium_Java.pdf` |
| API variant | REST Assured + Postman + API | `data/resumes/Gajanan_Bankar_Resume_API_Automation.pdf` |

---

## Important Notes

- **Naukri session expires every ~48 hours** — run `auth login` to refresh
- **Dry-run is ON by default** — use `--live` flag to actually submit applications
- **Never commit .env** — it's in .gitignore
- **Naukri selectors may break** when they update their site — all selectors are in `src/scrapers/naukri/selectors.ts`
- **Indeed India jobs are mostly "Apply on company site"** — the tool opens them in browser for manual apply
