// Prepara build/env.produccion para el instalador: las claves de .env que la app necesita (inicio de sesión con
// Google), sin la clave de la API de YouTube, que la versión instalada ya no usa. No se sube a GitHub.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const KEEP = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
const lines = fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/).filter(l => KEEP.some(k => l.startsWith(k + '=')));
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
fs.writeFileSync(path.join(root, 'build', 'env.produccion'), lines.join('\n') + '\n');
console.log('env.produccion listo con ' + lines.length + ' claves (' + KEEP.join(', ') + ')');
