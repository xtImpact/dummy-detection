/** File helpers of the log store: temp-file writes and folder removal with retries (spec wcl.md 6.2, 6.4). */
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Writes `<file>.tmp`, then renames it over `file`, so a crash never leaves half a file. */
export async function writeAtomic(file: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await writeFile(temp, data)
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(temp, file)
      return
    } catch (error) {
      // Windows refuses a rename while another process has the target open; try again shortly
      if (attempt >= 3) {
        await unlink(temp).catch(() => undefined)
        throw error
      }
      await pause(50 * attempt)
    }
  }
}

export async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return undefined
  }
}

/** Removes a folder; retries up to 3 times when the OS refuses (spec wcl.md 6.2). */
export async function removeFolder(dir: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rm(dir, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt >= 3) throw error
      await pause(100 * attempt)
    }
  }
}
