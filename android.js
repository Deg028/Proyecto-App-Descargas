// Arranque de Tonea dentro de la app de Android: Node.js móvil ejecuta este archivo con la configuración en JSON
// (carpetas, yt-dlp de youtubedl-android, QuickJS, ffmpeg). Es el mismo servidor que en el PC, solo para este teléfono.
const cfg = JSON.parse(process.argv[2] || '{}');
for (const [k, v] of Object.entries(cfg)) process.env[k] = String(v);
process.chdir(__dirname);
process.on('uncaughtException', e => console.error('Tonea: error sin capturar', (e && e.stack) || e));
process.on('unhandledRejection', e => console.error('Tonea: promesa rechazada', (e && e.stack) || e));

// Node.js móvil viene sin ICU: no hay Intl ni descomposición de acentos. Lo poco que Tonea y youtubei.js usan se
// reemplaza aquí. (Los \p{…} de las expresiones regulares ya se cambiaron por rangos al empaquetar.)
if (typeof Intl === 'undefined') {
  const timeZone = process.env.TONEA_TZ || 'UTC';
  const DateTimeFormat = function () {
    return { resolvedOptions: () => ({ locale: 'es', calendar: 'gregory', numberingSystem: 'latn', timeZone }), format: d => new Date(d === undefined ? Date.now() : d).toLocaleString() };
  };
  const NumberFormat = function () { return { format: n => String(n), resolvedOptions: () => ({ locale: 'es' }) }; };
  const Collator = function () { return { compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0) }; };
  globalThis.Intl = { DateTimeFormat, NumberFormat, Collator, getCanonicalLocales: l => [].concat(l || []) };
}
if ('é'.normalize('NFD') === 'é') {
  const MARKS = { '̀': 'ÀÈÌÒÙàèìòù|AEIOUaeiou', '́': 'ÁÉÍÓÚÝáéíóúý|AEIOUYaeiouy', '̂': 'ÂÊÎÔÛâêîôû|AEIOUaeiou',
    '̃': 'ÃÑÕãñõ|ANOano', '̈': 'ÄËÏÖÜäëïöüÿ|AEIOUaeiouy', '̊': 'Åå|Aa', '̧': 'Çç|Cc' };
  const DEC = {};
  for (const [mark, pair] of Object.entries(MARKS)) { const [from, to] = pair.split('|'); [...from].forEach((c, i) => { DEC[c] = to[i] + mark; }); }
  const re = new RegExp('[' + Object.keys(DEC).join('') + ']', 'g');
  const native = String.prototype.normalize;
  String.prototype.normalize = function (form) {
    const s = native.call(this, form);
    return form === 'NFD' || form === 'NFKD' ? s.replace(re, c => DEC[c]) : s;
  };
}

require('./server').start()
  .then(() => console.log('TONEA_LISTO ' + (process.env.PORT || 3000)))
  .catch(e => console.error('Tonea: no se pudo arrancar', (e && e.stack) || e));
