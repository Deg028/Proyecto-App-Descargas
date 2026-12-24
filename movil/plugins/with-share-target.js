// «Descargar con Tonea» en el menú Compartir de Android (YouTube, TikTok, Instagram, Facebook, el navegador…).
// Es un alias de la actividad principal con su propio nombre: lo compartido (un texto con el enlace) llega a la app,
// que abre el panel para elegir video o audio y la calidad.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withShareTarget(config) {
  return withAndroidManifest(config, cfg => {
    const app = cfg.modResults.manifest.application[0];
    const main = (app.activity || []).find(a => a.$['android:name'] === '.MainActivity');
    if (!main) return cfg;
    app['activity-alias'] = (app['activity-alias'] || []).filter(a => a.$['android:name'] !== '.DescargarConTonea');
    app['activity-alias'].push({
      $: {
        'android:name': '.DescargarConTonea',
        'android:targetActivity': '.MainActivity',
        'android:label': 'Descargar con Tonea',
        'android:exported': 'true'
      },
      'intent-filter': [{
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }]
      }]
    });
    return cfg;
  });
};
