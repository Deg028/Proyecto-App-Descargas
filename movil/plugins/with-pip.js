// Imagen en imagen (ventana flotante del video sobre otras apps): la actividad principal la declara y no se reinicia
// al cambiar de tamaño ni de orientación (el video sigue sonando al pasar a la ventana pequeña o a horizontal).
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withPip(config) {
  return withAndroidManifest(config, cfg => {
    const app = cfg.modResults.manifest.application[0];
    const main = (app.activity || []).find(a => a.$['android:name'] === '.MainActivity');
    if (!main) return cfg;
    main.$['android:supportsPictureInPicture'] = 'true';
    main.$['android:resizeableActivity'] = 'true';
    const need = ['orientation', 'screenSize', 'smallestScreenSize', 'screenLayout'];
    const cur = String(main.$['android:configChanges'] || '').split('|').filter(Boolean);
    main.$['android:configChanges'] = [...new Set([...cur, ...need])].join('|');
    return cfg;
  });
};
