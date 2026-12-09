/** Every route module of the local server. `handle.ts` (T1) dispatches over this list. */
import { compareRoutes } from './compare/routes'
import { logRoutes } from './logs/routes'
import type { RouteModule } from './module'

export const routeModules: RouteModule[] = [logRoutes, compareRoutes]
