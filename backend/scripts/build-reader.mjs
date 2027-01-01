import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
if (process.platform === 'darwin') {
  const src = 'native/ReceiptReader.swift',
    out = 'dist/receipt-reader';
  mkdirSync('dist', { recursive: true });
  if ((statSync(out, { throwIfNoEntry: false })?.mtimeMs ?? 0) < statSync(src).mtimeMs)
    execFileSync('swiftc', ['-module-cache-path', '.cache/swift', '-O', src, '-o', out], {
      stdio: 'inherit',
    });
}
