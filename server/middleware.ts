import { createMiddleware } from 'hono/factory'
import type { PublicUser } from './auth'
import { getUserFromRequest } from './auth'

export type AppVariables = {
  user: PublicUser
}

export const requireAuth = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
  const user = await getUserFromRequest(c)
  if (!user) {
    return c.json({ error: 'Sign in required.' }, 401)
  }
  c.set('user', user)
  await next()
})

export const requireAdmin = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
  const user = c.get('user')
  if (!user || user.role !== 'ADMIN') {
    return c.json({ error: 'Admin access required.' }, 403)
  }
  await next()
})

/**
 * Allow any of the listed roles. ADMIN always passes: an administrator should
 * never be locked out of a screen a narrower role can see.
 */
export const requireRoles = (...roles: Array<'ADMIN' | 'EDITOR' | 'HR'>) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const user = c.get('user')
    if (!user || (user.role !== 'ADMIN' && !roles.includes(user.role))) {
      return c.json({ error: 'You do not have access to this area.' }, 403)
    }
    await next()
  })
