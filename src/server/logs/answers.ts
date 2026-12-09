/**
 * The disk answer store of one log: `wcl/<key>.json.gz` plus `wcl/index.json` (key → file and the
 * request in readable form). Spec wcl.md 6.3-6.4: nothing is written while the analysis runs;
 * afterwards the folder holds exactly the answers this analysis read or downloaded.
 */
import { readdir, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import type { AnswerStore, StoredRequest } from '../../wcl'
import { readJson, writeAtomic } from './files'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

export const INDEX_FILE = 'index.json'

export type AnswerIndex = Record<string, { file: string; request: StoredRequest }>

const fileOf = (key: string) => `${key}.json.gz`

export class DiskAnswers implements AnswerStore {
  readonly dir: string
  /** false: every request goes to Warcraft Logs (`refresh`, first download) */
  readonly useStored: boolean
  readonly read = new Map<string, AnswerIndex[string]>()
  readonly downloaded = new Map<string, { request: StoredRequest; answer: unknown }>()
  private index: Promise<AnswerIndex> | null = null

  constructor(dir: string, useStored: boolean) {
    this.dir = dir
    this.useStored = useStored
  }

  private loadIndex(): Promise<AnswerIndex> {
    this.index ??= readJson<AnswerIndex>(join(this.dir, INDEX_FILE)).then((index) =>
      index && typeof index === 'object' ? index : {},
    )
    return this.index
  }

  async get(key: string): Promise<unknown | undefined> {
    if (!this.useStored) return undefined
    const entry = (await this.loadIndex())[key]
    if (!entry || typeof entry.file !== 'string') return undefined
    try {
      const text = (await gunzipAsync(await readFile(join(this.dir, entry.file)))).toString('utf8')
      const answer = JSON.parse(text) as unknown
      this.read.set(key, entry)
      return answer
    } catch {
      return undefined // missing, unreadable or damaged: download it
    }
  }

  put(key: string, request: StoredRequest, answer: unknown): void {
    this.downloaded.set(key, { request, answer })
  }

  /** Writes the downloaded answers and the index, then deletes every other file of the folder. */
  async commit(): Promise<void> {
    const index: AnswerIndex = {}
    for (const [key, entry] of this.read) index[key] = entry
    for (const [key, { request, answer }] of this.downloaded) {
      const file = fileOf(key)
      await writeAtomic(join(this.dir, file), await gzipAsync(Buffer.from(JSON.stringify(answer), 'utf8')))
      index[key] = { file, request }
    }
    await writeAtomic(join(this.dir, INDEX_FILE), JSON.stringify(index, null, 1))

    const keep = new Set([INDEX_FILE, ...Object.values(index).map((entry) => entry.file)])
    let names: string[] = []
    try {
      names = await readdir(this.dir)
    } catch {
      return
    }
    await Promise.all(names.filter((name) => !keep.has(name)).map((name) => unlink(join(this.dir, name)).catch(() => undefined)))
  }
}
