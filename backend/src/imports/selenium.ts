import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Builder, type WebDriver } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { z } from 'zod';
import { LocalError } from '../api/common.js';

const binary = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const manager = resolve(
  dirname(createRequire(import.meta.url).resolve('selenium-webdriver')),
  'bin/macos/selenium-manager',
);

// Resolve asynchronously so first-run driver installation cannot block the API.
// ChromeDriver owns a temporary profile. Do not attach to the user's Chrome profile.
export async function localChrome(signal: AbortSignal): Promise<WebDriver> {
  try {
    const { stdout } = await promisify(execFile)(
      manager,
      [
        '--browser',
        'chrome',
        '--browser-path',
        binary,
        '--avoid-stats',
        '--avoid-browser-download',
        '--timeout',
        '30',
        '--output',
        'json',
      ],
      { signal, timeout: 45000, encoding: 'utf8' },
    );
    const { result } = z
      .object({
        result: z.object({
          code: z.literal(0),
          driver_path: z.string().regex(/^\/.+\/chromedriver$/),
        }),
      })
      .parse(JSON.parse(stdout));
    signal.throwIfAborted();
    const service = new chrome.ServiceBuilder(result.driver_path);
    service.setLoopback(true).setStdio('ignore');
    const options = new chrome.Options();
    options.setChromeBinaryPath(binary);
    options.addArguments(
      '--incognito',
      '--disable-sync',
      '--no-first-run',
      '--window-size=1300,900',
    );
    options.setPageLoadStrategy('eager');
    options.setUserPreferences({
      credentials_enable_service: false,
      'profile.password_manager_enabled': false,
      'profile.default_content_setting_values.notifications': 2,
    });
    return await new Builder()
      .disableEnvironmentOverrides()
      .forBrowser('chrome')
      .setChromeService(service)
      .setChromeOptions(options)
      .build();
  } catch {
    signal.throwIfAborted();
    throw new LocalError(
      'Chrome could not start. Check Google Chrome is installed and Selenium Manager can download its matching driver.',
    );
  }
}
