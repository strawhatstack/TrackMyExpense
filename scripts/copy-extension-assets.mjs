import { cp } from 'node:fs/promises';

const extension = new URL('../extension/', import.meta.url);
await cp(new URL('public/', extension), new URL('dist/', extension), { recursive: true });
