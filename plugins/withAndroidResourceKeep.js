const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const KEEP_XML_CONTENTS = `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools"
    tools:keep="@drawable/notification_icon,@color/notification_icon_color,@drawable/splashscreen_logo,@string/google_*,@string/gcm_*,@string/default_web_client_id,@string/project_id" />
`;

/**
 * Ensures Android resource shrinking (enableShrinkResourcesInReleaseBuilds)
 * never strips dynamically-resolved Firebase / Google Sign-In config strings,
 * notification icons, or splash screen drawables.
 */
module.exports = function withAndroidResourceKeep(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const rawDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'raw'
      );
      await fs.promises.mkdir(rawDir, { recursive: true });
      await fs.promises.writeFile(path.join(rawDir, 'keep.xml'), KEEP_XML_CONTENTS, 'utf8');
      return modConfig;
    },
  ]);
};
