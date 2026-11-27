import pb from '@/lib/pocketbase/client'

export async function logAudit(
  action: string,
  entity: string,
  entityId?: string,
  details?: Record<string, unknown>,
) {
  try {
    const user = pb.authStore.record
    await pb.collection('audit_logs').create({
      user: user?.id || null,
      user_email: user?.email || 'sistema',
      action,
      entity,
      entity_id: entityId || '',
      details: details || {},
      ip_address: window.location.hostname,
    })
  } catch (e) {
    console.warn('Falha silenciosa ao registrar audit_log:', e)
  }
}
