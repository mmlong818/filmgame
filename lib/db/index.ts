// 双模数据库入口（Phase 4）：
// 1. 当显式配置了 DATABASE_URL=postgres://...（或 postgresql://...）且未强制 FILMGAME_DB_DRIVER=pglite 时，
//    走标准 node-postgres 连接池直连外部/容器 Postgres；
// 2. 当未配置 DATABASE_URL（开箱即用零 Docker 模式）或配置为 pglite:// / memory:// 时，
//    自动启动本地嵌入式 @electric-sql/pglite（默认落盘于 data/pglite/）并幂等完成建表迁移；
// 3. 采用惰性单例初始化：Next.js 多 worker 构建收集路由元数据时不会在模块导入阶段争抢本地文件锁或建立连接。
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { Pool } from 'pg'
import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import * as schema from './schema.ts'
import { PGLITE_BOOTSTRAP_SQL } from './pgliteBootstrap.ts'

export type DbDriverKind = 'postgres' | 'pglite'
type AppDb = NodePgDatabase<typeof schema>

interface DbRuntime {
  driver: DbDriverKind
  db: AppDb
  bootReady: Promise<void>
  close: () => Promise<void>
}

const globalForDb = globalThis as unknown as {
  __filmgameDbRuntime?: DbRuntime
}

export function resolveDbConfig():
  | { driver: 'postgres'; connectionString: string }
  | { driver: 'pglite'; dataDir: string | undefined } {
  const forced = (process.env.FILMGAME_DB_DRIVER ?? '').trim().toLowerCase()
  const rawUrl = (process.env.DATABASE_URL ?? '').trim()

  if (
    forced !== 'pglite' &&
    (rawUrl.startsWith('postgres://') || rawUrl.startsWith('postgresql://'))
  ) {
    return { driver: 'postgres', connectionString: rawUrl }
  }

  const rawDir = (process.env.PGLITE_DATA_DIR ?? rawUrl).trim()
  if (
    rawDir === 'memory://' ||
    rawDir === 'pglite://memory' ||
    rawDir === ':memory:'
  ) {
    return { driver: 'pglite', dataDir: undefined }
  }

  if (rawDir.startsWith('pglite://')) {
    const sub = rawDir.slice('pglite://'.length).trim()
    return { driver: 'pglite', dataDir: sub ? path.resolve(process.cwd(), sub) : path.join(process.cwd(), 'data', 'pglite') }
  }
  if (rawDir.startsWith('file://')) {
    return { driver: 'pglite', dataDir: path.resolve(process.cwd(), rawDir.slice('file://'.length)) }
  }
  if (rawDir) {
    return { driver: 'pglite', dataDir: path.resolve(process.cwd(), rawDir) }
  }

  return { driver: 'pglite', dataDir: path.join(process.cwd(), 'data', 'pglite') }
}

function initRuntime(): DbRuntime {
  const cfg = resolveDbConfig()
  if (cfg.driver === 'postgres') {
    const pgPool = new Pool({
      connectionString: cfg.connectionString,
      max: 10,
    })
    const instance = drizzleNodePg(pgPool, { schema })
    return {
      driver: 'postgres',
      db: instance,
      bootReady: Promise.resolve(),
      close: async () => {
        await pgPool.end()
      },
    }
  }

  if (cfg.dataDir) {
    mkdirSync(cfg.dataDir, { recursive: true })
  }
  const client = cfg.dataDir ? new PGlite(cfg.dataDir) : new PGlite()
  // PGlite 内部对所有 exec/query 持有串行互斥队列：立即入队建表语句可保证所有后续 Drizzle 查询在其完成后执行
  const bootReady = client.exec(PGLITE_BOOTSTRAP_SQL).then(() => undefined)
  const instance = drizzlePglite(client, { schema }) as unknown as AppDb

  return {
    driver: 'pglite',
    db: instance,
    bootReady,
    close: async () => {
      await bootReady.catch(() => {})
      if (!client.closed) await client.close()
    },
  }
}

function getRuntime(): DbRuntime {
  if (!globalForDb.__filmgameDbRuntime) {
    globalForDb.__filmgameDbRuntime = initRuntime()
  }
  return globalForDb.__filmgameDbRuntime
}

export function getActiveDbDriver(): DbDriverKind {
  return globalForDb.__filmgameDbRuntime?.driver ?? resolveDbConfig().driver
}

export async function ensureDbReady(): Promise<void> {
  await getRuntime().bootReady
}

/** 供测试或脚本关闭当前连接并重置单例（切换 memory:// 与文件库时使用） */
export async function resetDbConnection(): Promise<void> {
  const cur = globalForDb.__filmgameDbRuntime
  globalForDb.__filmgameDbRuntime = undefined
  if (cur) await cur.close()
}

export const pool = {
  end: async (): Promise<void> => {
    await resetDbConnection()
  },
}

// 惰性代理：保持既有 `import { db } from './index.ts'` 零改动兼容，且不在 import 阶段提前抢锁
export const db: AppDb = new Proxy({} as AppDb, {
  get(_target, prop) {
    const activeDb = getRuntime().db as unknown as Record<PropertyKey, unknown>
    const val = activeDb[prop]
    return typeof val === 'function' ? (val as (...args: unknown[]) => unknown).bind(activeDb) : val
  },
})
