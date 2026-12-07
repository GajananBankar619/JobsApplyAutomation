// ABOUTME: Converts rendered resume HTML into a PDF file using Playwright.
// ABOUTME: Uses headless Chromium for consistent, high-quality PDF output.

import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../utils/logger.js';

export class PdfGenerator {
  async generatePdf(html: string, outputPath: string): Promise<string> {
    const outputDir = path.dirname(outputPath);
    await mkdir(outputDir, { recursive: true });

    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle' });

      await page.pdf({
        path: outputPath,
        format: 'A4',
        margin: {
          top: '15mm',
          right: '15mm',
          bottom: '15mm',
          left: '15mm',
        },
        printBackground: true,
      });

      logger.success(`PDF generated: ${outputPath}`);
      return outputPath;
    } finally {
      await browser.close();
    }
  }
}
