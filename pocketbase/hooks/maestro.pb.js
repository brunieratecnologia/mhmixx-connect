/**
 * pb_hooks for MHMIXX CONNECT
 * - Maestro Integration endpoints under /backend/v1/mhmixx/maestro/...
 * - Atomic queue reservation and execution results
 *
 * Scoping rule: PocketBase JSVM requires all helper logic to be inline inside router callbacks.
 */

// 1. GET /backend/v1/mhmixx/maestro/status - Consult status of integration
routerAdd('GET', '/backend/v1/mhmixx/maestro/status', (e) => {
  const authHeader = e.request.header.get('Authorization') || ''
  const maestroSecret = $os.getenv('MAESTRO_API_KEY') || 'mhmixx_maestro_secret_v1'

  const isBearer = authHeader.startsWith('Bearer ') && authHeader.slice(7).trim() === maestroSecret
  const authRecord = e.auth
  const isUser = !!(authRecord && authRecord.id)

  if (!isBearer && !isUser) {
    return e.json(401, {
      error: 'Não autorizado: forneça token Bearer válido ou sessão autenticada.',
    })
  }

  let config = null
  try {
    config = $app.findFirstRecordByData('integrations_config', 'key', 'main')
  } catch (_) {}

  return e.json(200, {
    status: config ? config.getString('connection_status') : 'nao_configurada',
    environment_mode: config ? config.getString('environment_mode') : 'testes',
    production_blocked: true,
    production_reason:
      'Modo de produção bloqueado até homologação da integração com Adapta Maestro e provedor WhatsApp.',
    maestro_endpoint_configured: config ? !!config.getString('maestro_endpoint') : false,
    whatsapp_provider_configured: config ? !!config.getString('whatsapp_provider') : false,
    sender_phone: config ? config.getString('sender_phone') : '',
    last_execution_at: config ? config.getString('last_execution_at') : null,
    last_error: config ? config.getString('last_error') : null,
    system_time: new Date().toISOString(),
    timezone: 'America/Sao_Paulo',
    version: '0.0.1',
  })
})

// 2. GET /backend/v1/mhmixx/maestro/pending - Query pending messages in queue
routerAdd('GET', '/backend/v1/mhmixx/maestro/pending', (e) => {
  const authHeader = e.request.header.get('Authorization') || ''
  const maestroSecret = $os.getenv('MAESTRO_API_KEY') || 'mhmixx_maestro_secret_v1'

  const isBearer = authHeader.startsWith('Bearer ') && authHeader.slice(7).trim() === maestroSecret
  const authRecord = e.auth
  const isUser = !!(authRecord && authRecord.id)

  if (!isBearer && !isUser) {
    return e.json(401, { error: 'Não autorizado.' })
  }

  const limit = parseInt(e.request.url.query().get('limit') || '20', 10)
  const records = $app.findRecordsByFilter(
    'queue_items',
    "status = 'pendente' || status = 'programado'",
    'scheduled_at',
    limit,
    0,
  )

  const items = records.map((r) => ({
    id: r.id,
    recipient_name: r.getString('recipient_name'),
    recipient_phone: r.getString('recipient_phone'),
    message_title: r.getString('message_title'),
    content_snapshot: r.getString('content_snapshot'),
    scheduled_at: r.getString('scheduled_at'),
    status: r.getString('status'),
    attempts: r.getInt('attempts'),
    max_attempts: r.getInt('max_attempts') || 3,
    idempotency_key: r.getString('idempotency_key'),
  }))

  return e.json(200, {
    total: items.length,
    items: items,
  })
})

// 3. POST /backend/v1/mhmixx/maestro/reserve - Atomic reservation of a queue item
routerAdd('POST', '/backend/v1/mhmixx/maestro/reserve', (e) => {
  const authHeader = e.request.header.get('Authorization') || ''
  const maestroSecret = $os.getenv('MAESTRO_API_KEY') || 'mhmixx_maestro_secret_v1'

  const isBearer = authHeader.startsWith('Bearer ') && authHeader.slice(7).trim() === maestroSecret
  const authRecord = e.auth
  const isUser = !!(authRecord && authRecord.id)

  if (!isBearer && !isUser) {
    return e.json(401, { error: 'Não autorizado.' })
  }

  let body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {}

  const workerId = body.worker_id || 'maestro_worker_1'
  const itemId = body.queue_item_id

  let reservedRecord = null

  $app.runInTransaction((txApp) => {
    let rec = null
    if (itemId) {
      try {
        rec = txApp.findRecordById('queue_items', itemId)
      } catch (_) {}
    } else {
      const candidates = txApp.findRecordsByFilter(
        'queue_items',
        "status = 'pendente' || status = 'programado'",
        'scheduled_at',
        1,
        0,
      )
      if (candidates.length > 0) {
        rec = candidates[0]
      }
    }

    if (!rec) {
      return
    }

    const currentStatus = rec.getString('status')
    if (currentStatus !== 'pendente' && currentStatus !== 'programado') {
      return
    }

    const attempts = rec.getInt('attempts') + 1
    const maxAttempts = rec.getInt('max_attempts') || 3

    if (attempts > maxAttempts) {
      rec.set('status', 'falhou')
      rec.set('last_error', 'Limite de 3 tentativas excedido antes do envio')
      txApp.save(rec)
      return
    }

    rec.set('status', 'processando')
    rec.set('attempts', attempts)
    rec.set('locked_at', new Date().toISOString())
    rec.set('locked_by', workerId)
    txApp.save(rec)

    reservedRecord = rec
  })

  if (!reservedRecord) {
    return e.json(404, { message: 'Nenhum item disponível para reserva no momento.' })
  }

  return e.json(200, {
    success: true,
    reserved_item: {
      id: reservedRecord.id,
      recipient_name: reservedRecord.getString('recipient_name'),
      recipient_phone: reservedRecord.getString('recipient_phone'),
      message_title: reservedRecord.getString('message_title'),
      content_snapshot: reservedRecord.getString('content_snapshot'),
      scheduled_at: reservedRecord.getString('scheduled_at'),
      status: reservedRecord.getString('status'),
      attempts: reservedRecord.getInt('attempts'),
      idempotency_key: reservedRecord.getString('idempotency_key'),
    },
  })
})

// 4. POST /backend/v1/mhmixx/maestro/result - Register result with provider confirmation & idempotency
routerAdd('POST', '/backend/v1/mhmixx/maestro/result', (e) => {
  const authHeader = e.request.header.get('Authorization') || ''
  const maestroSecret = $os.getenv('MAESTRO_API_KEY') || 'mhmixx_maestro_secret_v1'

  const isBearer = authHeader.startsWith('Bearer ') && authHeader.slice(7).trim() === maestroSecret
  const authRecord = e.auth
  const isUser = !!(authRecord && authRecord.id)

  if (!isBearer && !isUser) {
    return e.json(401, { error: 'Não autorizado.' })
  }

  const body = e.requestInfo().body || {}
  const itemId = body.queue_item_id
  const outcome = body.outcome // "aceito", "enviado", "entregue", "falhou"
  const providerMessageId = body.provider_message_id || ''
  const errorMessage = body.error_message || ''

  if (!itemId || !outcome) {
    return e.json(400, { error: 'queue_item_id e outcome são obrigatórios.' })
  }

  let updatedRecord = null
  let alreadyTerminal = false

  $app.runInTransaction((txApp) => {
    let rec = null
    try {
      rec = txApp.findRecordById('queue_items', itemId)
    } catch (_) {
      return
    }

    const currentStatus = rec.getString('status')
    if (currentStatus === 'entregue' || currentStatus === 'cancelado') {
      alreadyTerminal = true
      updatedRecord = rec
      return
    }

    const nowIso = new Date().toISOString()
    let currentLog = []
    try {
      currentLog = JSON.parse(rec.getString('execution_log')) || []
    } catch (_) {
      currentLog = []
    }

    currentLog.push({
      timestamp: nowIso,
      outcome: outcome,
      provider_message_id: providerMessageId,
      error_message: errorMessage,
    })

    rec.set('execution_log', JSON.stringify(currentLog))

    if (outcome === 'entregue') {
      rec.set('status', 'entregue')
      rec.set('delivered_at', nowIso)
      rec.set('sent_at', rec.getString('sent_at') || nowIso)
    } else if (outcome === 'enviado') {
      rec.set('status', 'enviado')
      rec.set('sent_at', nowIso)
    } else if (outcome === 'aceito') {
      rec.set('status', 'aceito')
    } else if (outcome === 'falhou') {
      rec.set('status', 'falhou')
      rec.set('last_error', errorMessage || 'Falha comunicada pelo provedor')
    }

    txApp.save(rec)
    updatedRecord = rec

    try {
      const cfg = txApp.findFirstRecordByData('integrations_config', 'key', 'main')
      cfg.set('last_execution_at', nowIso)
      if (outcome === 'falhou') {
        cfg.set('last_error', errorMessage || 'Erro registrado na execução da fila')
      }
      txApp.save(cfg)
    } catch (_) {}
  })

  if (!updatedRecord) {
    return e.json(404, { error: 'Item da fila não encontrado.' })
  }

  return e.json(200, {
    success: true,
    already_terminal: alreadyTerminal,
    id: updatedRecord.id,
    status: updatedRecord.getString('status'),
  })
})
