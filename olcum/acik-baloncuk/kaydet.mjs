// Ölçüm sayfasının sonuçlarını diske yazar (yalnız yerel; 127.0.0.1).
// node olcum/acik-baloncuk/kaydet.mjs <klasör>
import { createServer } from 'node:http'
import { writeFile, mkdir } from 'node:fs/promises'
import { join, basename } from 'node:path'

const dir = process.argv[2]
await mkdir(dir, { recursive: true })
createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', '*')
  if (req.method !== 'POST') return res.end()
  const name = basename(new URL(req.url, 'http://x').searchParams.get('ad') || 'cikti.bin')
  const chunks = []
  for await (const c of req) chunks.push(c)
  await writeFile(join(dir, name), Buffer.concat(chunks))
  res.end('ok')
}).listen(5199, '127.0.0.1')
