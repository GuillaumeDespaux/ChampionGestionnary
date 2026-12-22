const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signe l'APK de release avec la vraie clé, gardée HORS du dépôt : ~/.championnat/signing.properties
 * (storeFile, storePassword, keyAlias, keyPassword). Sans ce fichier, le build garde la clé de test et prévient.
 */
const MARK = '// championnat: signature de release';

const LOAD = `${MARK}
def championnatSigning = new Properties()
def championnatSigningFile = new File(System.getProperty('user.home'), '.championnat/signing.properties')
if (championnatSigningFile.exists()) {
    championnatSigningFile.withInputStream { championnatSigning.load(it) }
} else {
    logger.warn('ATTENTION : ~/.championnat/signing.properties absent, APK signe avec la cle de TEST. Ne pas le distribuer.')
}

android {`;

const CONFIG = `signingConfigs {
        if (championnatSigning.storeFile) {
            release {
                storeFile file(championnatSigning.storeFile)
                storePassword championnatSigning.storePassword
                keyAlias championnatSigning.keyAlias
                keyPassword championnatSigning.keyPassword
            }
        }`;

function replaceOnce(src, search, value, what) {
  if (!search.test(src)) throw new Error(`withReleaseSigning : « ${what} » introuvable dans build.gradle`);
  return src.replace(search, () => value);
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let s = c.modResults.contents;
    if (s.includes(MARK)) return c;
    s = replaceOnce(s, /^android \{/m, LOAD, 'android {');
    s = replaceOnce(s, /signingConfigs \{/, CONFIG, 'signingConfigs {');
    // Seulement dans buildTypes.release : la version debug garde la clé de test.
    const types = s.indexOf('buildTypes {');
    const release = s.indexOf('release {', types);
    if (types < 0 || release < 0) throw new Error('withReleaseSigning : buildTypes.release introuvable');
    const tail = replaceOnce(
      s.slice(release),
      /signingConfig signingConfigs\.debug/,
      'signingConfig championnatSigning.storeFile ? signingConfigs.release : signingConfigs.debug',
      'signingConfig release',
    );
    c.modResults.contents = s.slice(0, release) + tail;
    return c;
  });
};
