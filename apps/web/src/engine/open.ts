/** Opens documents through the registry, which keeps one that still holds unsaved writing. */
import { storage } from './app.ts'
import { enterAs } from './registry.ts'
import { DocSession } from './session.ts'

export * from './registry.ts'

export const enter = (id: string, pauseMs: number): DocSession => enterAs(id, () => DocSession.open(storage(), id, { coalesce: { pauseMs } }))
