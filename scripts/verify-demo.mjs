// Read-only verification. Never creates orders, authenticates, or calls Pey.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function verify(rawUrl, expectedVersion, expectJury, expectedSHA) {
  const origin = new URL(rawUrl);
  assert(!origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash,
    'Indica únicamente el origen de NEXA, sin credenciales, rutas ni parámetros.');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  assert(origin.protocol === 'https:' || (origin.protocol === 'http:' && loopback),
    'La demo externa debe usar HTTPS.');
  const get = async (path, type) => {
    const response = await fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(8000) });
    assert.equal(response.status, 200, path + ' no devolvió HTTP 200');
    assert(response.headers.get('content-type')?.startsWith(type), path + ' devolvió un tipo incorrecto');
    return response;
  };
  for (const path of ['/api/health', '/api/ready']) {
    const response = await get(path, 'application/json');
    const state = await response.json();
    assert.equal(state.mode, 'demo', path + ' no está en modo demo');
    assert.equal(state.realPaymentsEnabled, false, path + ' no confirma que los cobros estén desactivados');
    assert.equal(state.version, expectedVersion, path + ' publicó otra versión');
    if (expectedSHA) assert.equal(state.releaseSHA, expectedSHA, path + ' publicó otro SHA');
    if (expectJury && path.endsWith('/health')) assert.equal(state.jurySandbox, true, 'Falta habilitar el ensayo del jurado');
    if (path.endsWith('/ready')) assert(state.ready === true && state.database === true, 'La base no está lista');
  }
  const manifest = await (await get('/manifest.webmanifest', 'application/manifest+json')).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const path of ['/icon-180.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png']) {
    const icon = await get(path, 'image/png');
    assert((await icon.arrayBuffer()).byteLength > 24, path + ' está vacío');
  }
  await (await get('/sw.js', 'text/javascript')).text();
  const html = await (await get('/', 'text/html')).text();
  assert.match(html, /href="\/manifest\.webmanifest"/);
  assert.match(html, /href="\/icon-180\.png"/);
  console.log(`NEXA ${expectedVersion}: demo disponible, base lista, PWA servida y cobros reales desactivados.`);
}

try {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const args = process.argv.slice(2);
  const expectJury = args.includes('--jury');
  const shas = args.filter(arg => arg.startsWith('--sha='));
  const expectedSHA = shas[0]?.slice(6);
  const origins = args.filter(arg => arg !== '--jury' && !arg.startsWith('--sha='));
  assert(origins.length <= 1 && shas.length <= 1 && (!shas.length || /^[a-f0-9]{40}$/.test(expectedSHA)),
    'Uso: npm run verify:demo -- [origen] [--jury] [--sha=SHA]');
  await verify(origins[0] || 'http://127.0.0.1:18300', version, expectJury, expectedSHA);
} catch (error) {
  console.error('No se pudo verificar NEXA:', error.message);
  process.exitCode = 1;
}
