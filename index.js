const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

const chrome = join(__dirname, 'browser', 'chrome-win64', 'chrome.exe');
const extension = join(__dirname, 'extension');
const portal = 'https://cbcc.binhdanhocvuso.gov.vn/';

function getLaunchOptions() {
  if (!process.env.LOCALAPPDATA) throw new Error('Không tìm thấy thư mục LocalAppData của Windows.');
  if (!existsSync(chrome)) throw new Error('Thiếu Chrome riêng. Hãy chạy npm.cmd run browser:install.');
  if (!existsSync(join(extension, 'manifest.json')) || !existsSync(join(extension, 'timeline.js'))) {
    throw new Error('Thiếu tệp của tiện ích trong thư mục extension.');
  }
  const profile = join(process.env.LOCALAPPDATA, 'CBCC-Study', 'User Data');
  const args = [
    '--user-data-dir=' + profile,
    '--load-extension=' + extension,
    '--no-first-run',
    '--no-default-browser-check',
    portal,
  ];
  return { chrome, args };
}

function launch() {
  const { chrome, args } = getLaunchOptions();
  const browser = spawn(chrome, args, { detached: true, stdio: 'ignore' });
  browser.once('error', error => {
    console.error('Không mở được Chrome CBCC.', error.message);
    process.exitCode = 1;
  });
  browser.once('spawn', () => {
    console.log('Đã mở Chrome riêng cho CBCC. Bảng mốc tự hiện khi vào bài học.');
    browser.unref();
  });
}

if (require.main === module) {
  try {
    if (process.argv.includes('--shortcut-config')) console.log(JSON.stringify(getLaunchOptions()));
    else launch();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { getLaunchOptions };
