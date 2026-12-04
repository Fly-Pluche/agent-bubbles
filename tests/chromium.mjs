import { existsSync } from 'node:fs';
import { join } from 'node:path';

function detectBrowser() {
  const paths = [
    process.env.CHROME_BINARY,
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  ];
  return paths.find(path => path && existsSync(path));
}

export const browser = detectBrowser();
export const browserRequired = { skip: !browser && 'Set CHROME_BINARY to run the Chromium integration test.' };
