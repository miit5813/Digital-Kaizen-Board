import { prisma } from '../db.js'

export async function getUserAccess(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isActive: true, roles: { include: { role: true } } },
  })
  if (!user?.isActive) return null
  return {
    id: userId,
    roles: user.roles.map(r => r.role.name),
    roleIds: user.roles.map(r => r.roleId),
    permissions: [...new Set(user.roles.flatMap(r => r.role.permissions))],
  }
}
