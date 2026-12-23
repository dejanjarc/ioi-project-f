import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// Vite selects the files from the module graph. Verify their bytes without a second file list.
const source = new URL('../data/', import.meta.url)
const output = new URL('../web/dist/data/', import.meta.url)
const entries = await readdir(output, { recursive: true, withFileTypes: true })
const files = entries.filter((entry) => entry.isFile())
assert.ok(files.length, 'No data assets in the build')

for (const file of files) {
  const built = join(file.parentPath, file.name)
  const original = join(fileURLToPath(source), relative(fileURLToPath(output), built))
  assert.ok((await readFile(original)).equals(await readFile(built)), file.name)
}
