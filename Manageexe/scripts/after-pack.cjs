const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const { rcedit } = await import('rcedit');
  const exePath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.exe`
  );
  const iconPath = path.resolve(__dirname, '..', 'build', 'icon.ico');
  console.log(`[after-pack] Applying Kalas icon to ${exePath}`);
  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: 'Kalas Management',
      FileDescription: 'Kalas Management Desktop App',
      CompanyName: 'Kalas',
    },
  });
};
