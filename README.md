# JobsApplyAutomation

Automated job search and application tool for **Naukri**, **LinkedIn**, and **Indeed India**. Scrapes jobs, scores them against your skill profile, and auto-applies where possible — with smart resume selection per job type.

Built with **Playwright** + **TypeScript**.

## Features

- **Multi-site scraping** — Search Naukri, LinkedIn, and Indeed India with keyword/location filters
- **Skill-based scoring** — Matches jobs against your profile using a skill taxonomy and keyword extraction
- **Auto-apply** — Naukri direct-apply and LinkedIn Easy Apply with full form filling (text inputs, dropdowns, radio buttons, checkboxes)
- **Smart resume selection** — Automatically picks the right resume variant (Playwright/TypeScript, Selenium/Java, or API Automation) based on job title and matched skills
- **Email apply** — Sends personalized emails with resume via Gmail SMTP to jobs with HR contact info
- **Manual apply assist** — Opens company-site redirect jobs in browser for manual application
- **Application tracking** — Track status, stats, and export to CSV
- **Daily pipeline** — One command to run the full scrape → match → apply workflow
- **Anti-detection** — Pinned user agent, realistic delays with jitter
- **Debug screenshots** — Captures form state on failures for troubleshooting

## Supported Job Sites

| Site | Scrape | Auto-Apply | Manual Apply | Email Apply |
|------|--------|------------|--------------|-------------|
| Naukri | Yes | Yes (direct apply) | Yes (company redirects) | Yes (HR email) |
| LinkedIn | Yes | Yes (Easy Apply) | Yes (external redirects) | No |
| Indeed India | Yes | Mostly manual | Yes | Yes |

## Prerequisites

- **Node.js** 18+ 
- **Playwright** browsers installed
- **Gmail App Password** (for email apply feature — optional)
- Active **Naukri** and/or **LinkedIn** accounts

## Setup

### 1. Clone and install

```bash
git clone https://github.com/GajananBankar619/JobsApplyAutomation.git
cd JobsApplyAutomation
npm install
npx playwright install chromium
```

### 2. Environment variables

Create a `.env` file in the project root:

```env
GMAIL_USER=your-email@gmail.com
GMAIL_APP_PASSWORD=your-gmail-app-password
LOG_LEVEL=info
```

- `GMAIL_USER` and `GMAIL_APP_PASSWORD` are only needed for the email-apply feature
- Set `LOG_LEVEL=debug` for verbose output during troubleshooting

### 3. Login to job sites

```bash
# Login to Naukri (opens browser — log in manually, then press Enter)
npx tsx src/cli.ts auth login --site naukri

# Login to LinkedIn
npx tsx src/cli.ts auth login --site linkedin
```

Sessions are saved to `data/sessions/` and reused across runs.

### 4. Add your resumes

Place your resume files:

- `Gajanan_Bankar_Resume.pdf` — Default resume (project root)
- `data/resumes/Gajanan_Bankar_Resume_Selenium_Java.pdf` — For Selenium/Java jobs
- `data/resumes/Gajanan_Bankar_Resume_API_Automation.pdf` — For API testing jobs

The tool auto-selects the right resume based on job title and matched skills.

### 5. Check session status

```bash
npx tsx src/cli.ts auth status --site naukri
npx tsx src/cli.ts auth status --site linkedin
```

## Usage

### Quick Start — Daily Pipeline

Run everything in one command:

```bash
npx tsx src/cli.ts daily
```

This runs: **Scrape** (Naukri + Indeed + LinkedIn) → **Match** → **Auto-apply** (Naukri) → **Manual apply** → **Email apply** → **LinkedIn apply**

With options:

```bash
npx tsx src/cli.ts daily -k "playwright" "SDET" --min-score 60 --max-apply 10 --dry-run
```

### Step-by-Step Flow

#### Step 1: Scrape jobs

```bash
# Naukri
npx tsx src/cli.ts scrape naukri -k "Playwright automation" -l "Pune" --pages 5 --recent

# LinkedIn
npx tsx src/cli.ts scrape linkedin -k "test automation engineer" --pages 3

# Indeed
npx tsx src/cli.ts scrape indeed -k "SDET" -l "India" --pages 3
```

**Options:**
| Flag | Description |
|------|-------------|
| `-k, --keywords` | Search keywords |
| `-l, --location` | Location filter |
| `--pages <n>` | Max pages to scrape |
| `--recent` | Only jobs posted in last 24 hours |
| `--exp-min <n>` | Min experience years (Naukri only) |
| `--exp-max <n>` | Max experience years (Naukri only) |

#### Step 2: Match and score

```bash
npx tsx src/cli.ts match --min-score 50
```

Scores all scraped jobs against your skill profile and displays matches above the threshold.

#### Step 3: Apply

**Naukri auto-apply:**

```bash
# Preview (dry run — default)
npx tsx src/cli.ts apply --max 10

# Actually submit
npx tsx src/cli.ts apply --live --max 10

# Apply to a specific job
npx tsx src/cli.ts apply --live --job-id <naukri-job-id>
```

**LinkedIn Easy Apply:**

```bash
# Preview
npx tsx src/cli.ts linkedin-apply --max 10 --dry-run

# Apply
npx tsx src/cli.ts linkedin-apply --max 10
```

The LinkedIn apply flow handles:
- Multi-step forms (Next → Next → Review → Submit)
- Text inputs via `aria-label` detection
- Radio buttons with LinkedIn's non-standard DOM
- Dropdowns (CTC, notice period, education, etc.)
- Checkboxes (terms, certifications)
- Resume upload
- Validation error retry
- Debug screenshots on failure

**Manual apply (opens in browser):**

```bash
npx tsx src/cli.ts manual-apply --max 10
```

**Email apply (sends via Gmail SMTP):**

```bash
npx tsx src/cli.ts email-apply --max 10

# Export only without sending
npx tsx src/cli.ts email-apply --max 10 --no-send
```

### Track Applications

```bash
# List all applications
npx tsx src/cli.ts track list

# Filter by source or status
npx tsx src/cli.ts track list --source linkedin --status applied

# View stats dashboard
npx tsx src/cli.ts track stats

# Update a job's status
npx tsx src/cli.ts track update <job-id> --status interview --notes "Scheduled for Monday"

# Export to CSV
npx tsx src/cli.ts track export -o my-applications.csv
```

### Generate Tailored Resume

```bash
# Preview bullet reordering for a specific job
npx tsx src/cli.ts resume --job-id <id> --preview

# Generate tailored resume for all matched jobs
npx tsx src/cli.ts resume --all-matched
```

## All CLI Commands

| Command | Description |
|---------|-------------|
| `auth login --site <site>` | Save login session (naukri or linkedin) |
| `auth status --site <site>` | Check if session is valid |
| `scrape <site> -k <keywords>` | Scrape jobs from naukri/linkedin/indeed |
| `match` | Score scraped jobs against your profile |
| `apply` | Auto-apply to matched Naukri jobs |
| `linkedin-apply` | Auto-apply to LinkedIn Easy Apply jobs |
| `manual-apply` | Open company-site jobs in browser |
| `email-apply` | Send personalized emails with resume |
| `daily` | Run the full pipeline in one command |
| `resume` | Generate tailored resumes |
| `track list` | View tracked applications |
| `track stats` | Application statistics dashboard |
| `track update <id>` | Update job status/notes |
| `track export` | Export applications to CSV |

## Project Structure

```
src/
  cli.ts                    # Commander.js CLI entry point
  commands/                 # Command handlers
    apply.ts                # Naukri auto-apply
    linkedin-apply.ts       # LinkedIn Easy Apply
    daily.ts                # Full daily pipeline
    scrape.ts               # Job scraping (all sites)
    match.ts                # Job scoring/matching
    manual-apply.ts         # Browser-based manual apply
    email-apply.ts          # Email apply via SMTP
    auth.ts                 # Session login/status
    resume.ts               # Resume tailoring
    track.ts                # Application tracking
  scrapers/
    naukri/                 # Naukri scraper + apply flow
    linkedin/               # LinkedIn scraper + Easy Apply
    indeed/                 # Indeed scraper + apply flow
  matcher/                  # Skill taxonomy + job scorer
  tracker/                  # Application store + queries
  resume/                   # Resume data + PDF generator
  browser/                  # Browser manager + anti-detection
  config/                   # Config loader + defaults
  utils/                    # Logger, helpers, resume picker
scripts/                    # Diagnostic/debug scripts
data/
  sessions/                 # Login cookies (gitignored)
  resumes/                  # Resume variants (gitignored)
  screenshots/              # Debug screenshots (gitignored)
```

## Troubleshooting

**Session expired:**
```bash
npx tsx src/cli.ts auth login --site linkedin
```

**Debug logging:**
```bash
# Windows CMD
set LOG_LEVEL=debug && npx tsx src/cli.ts linkedin-apply --max 3

# PowerShell
$env:LOG_LEVEL="debug"; npx tsx src/cli.ts linkedin-apply --max 3
```

**Form not filling correctly:**
- Check `data/screenshots/` for debug screenshots captured on failure
- Run with `LOG_LEVEL=debug` to see which fields are matched/unmatched
- Add missing keywords to `TEXT_ANSWERS`, `RADIO_ANSWERS`, or `DROPDOWN_ANSWERS` in `src/scrapers/linkedin/LinkedInApplyFlow.ts`

**LinkedIn returns 0 jobs:**
- Session may be expired — re-login
- LinkedIn may be rate-limiting — wait a few minutes between scrapes
- Try different keyword combinations

## Tech Stack

- **TypeScript** + **Node.js** (ESM)
- **Playwright** — Browser automation and anti-detection
- **Commander.js** — CLI framework
- **Nodemailer** — Email sending via Gmail SMTP
- **Handlebars** — Email template rendering
- **chalk** + **cli-table3** + **ora** — Terminal UI

## License

Private — for personal use.
