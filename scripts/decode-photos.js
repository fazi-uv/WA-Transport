// WA Transport — decode car photos from repo-stored base64.
// The GitHub snapshot push tool only accepts UTF-8 text, so the real car
// photos live in the repo as *.jpg.b64 and are decoded to *.jpg at build
// time (npm run build runs this via the "prebuild" script). If a .jpg
// already exists and is newer than its .b64, it is left alone.
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'car-photos')
const outDir = join(root, 'public', 'images', 'cars')
mkdirSync(outDir, { recursive: true })
let decoded = 0
for (const f of readdirSync(srcDir)) {
  if (!f.endsWith('.jpg.b64')) continue
  const b64Path = join(srcDir, f)
  const jpgPath = join(outDir, f.replace(/\.b64$/, ''))
  if (existsSync(jpgPath) && statSync(jpgPath).mtimeMs >= statSync(b64Path).mtimeMs) continue
  writeFileSync(jpgPath, Buffer.from(readFileSync(b64Path, 'utf8').replace(/\s+/g, ''), 'base64'))
  decoded++
  console.log(`decoded ${f} -> ${jpgPath.split('/').pop()}`)
}
if (!decoded) console.log('car photos already decoded, nothing to do')
