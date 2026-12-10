import { readFile, writeFile, mkdir, cp, readdir } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = async path => (await readFile(path, 'utf8')).replace(/^\uFEFF/, '');
const manifest = JSON.parse(await read(join(root, 'releases.json')));
const version = manifest.releases?.[0]?.version;
if (manifest.schemaVersion !== 1 || !/^\d+\.\d+\.\d+$/.test(version || '')) throw Error('releases.json의 최신 버전을 확인해 주세요.');
function stampHtml(html) {
  const tag = `<meta name="app-version" content="${version}">`;
  html = /<meta name="app-version"[^>]*>/.test(html) ? html.replace(/<meta name="app-version"[^>]*>/, tag) : html.replace('<head>', `<head>\n  ${tag}`);
  html = html.replace(/(<script\b[^>]*\bsrc=["'])(\.\/js\/[^"']+?\.js)(?:\?[^"']*)?(["'])/g, `$1$2?v=${version}$3`);
  return html.replace(/(<link\b[^>]*\bhref=["'])(\.\/css\/[^"']+?\.css)(?:\?[^"']*)?(["'])/g, `$1$2?v=${version}$3`);
}
if (process.argv.includes('--prepare')) {
  const packagePath = join(root, 'package.json');
  const info = JSON.parse(await read(packagePath)); info.version = version;
  await writeFile(packagePath, `${JSON.stringify(info, null, 2)}\n`);
  const index = join(root, 'index.html'); await writeFile(index, stampHtml(await read(index)));
  console.log(`v${version} 버전 정보 반영 완료`);
} else if (process.argv.includes('--build')) {
  const output = join(root, 'public');
  await mkdir(output, { recursive: true });
  for (const file of ['.nojekyll', 'releases.json']) await cp(join(root, file), join(output, file));
  for (const directory of ['css', 'js', 'assets']) await cp(join(root, directory), join(output, directory), { recursive: true });
  await writeFile(join(output, 'index.html'), stampHtml(await read(join(root, 'index.html'))));
  async function stampModules(directory) {
    for (const file of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, file.name);
      if (file.isDirectory()) await stampModules(path);
      else if (file.name.endsWith('.js')) {
        const source = await read(path);
        const stamped = source.replace(/(from\s*|import\s*\(\s*|import\s*)(['"])(\.{1,2}\/[^'"?]+\.js)(?:\?[^'"]*)?\2/g,
          (_match, prefix, quote, specifier) => `${prefix}${quote}${specifier}?v=${version}${quote}`);
        await writeFile(path, stamped);
      }
    }
  }
  await stampModules(join(output, 'js'));
  console.log(`v${version} GitHub Pages 배포 파일 구성 완료: public/`);
} else throw Error('--prepare 또는 --build를 지정해 주세요.');
