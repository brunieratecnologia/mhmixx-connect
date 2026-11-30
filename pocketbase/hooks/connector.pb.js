/// <reference path="../pb_data/types.d.ts" />
/**
 * MHMIXX CONNECT v0.0.9 — Conector local Windows (whatsapp-web.js)
 *
 * Todas as funções são INLINE dentro de cada callback: o JSVM do PocketBase
 * executa callbacks em um pool separado, sem acesso a declarações top-level.
 *
 * v0.0.9 — TOLERÂNCIA na leitura da chave: ela é aceita de TODAS as fontes —
 * header X-Integration-Key, body JSON (campos integration_key | key) ou query
 * param integration_key. Motivo: conectores antigos (pré-v0.0.6) que ficaram
 * rodando em segundo plano não enviam o header e geravam 401 "header ausente"
 * eterno. A validação NÃO muda: sha256(chave recebida) x hash guardado, com
 * chave pura ou o próprio hash aceitos como antes. Sem Intl em momento algum
 * (o JSVM do PocketBase não tem o objeto Intl).
 *
 * Endpoints autenticados por chave de integração:
 *   GET  /backend/v1/mhmixx/connector/pending
 *   POST /backend/v1/mhmixx/connector/reserve
 *   POST /backend/v1/mhmixx/connector/result
 *   POST /backend/v1/mhmixx/connector/heartbeat
 *   POST /backend/v1/mhmixx/connector/test (autenticado como usuário do painel)
 *
 * Job agendado nativo (cronAdd "* * * * *") materializa agendamentos ativos na
 * fila no fuso America/Sao_Paulo, com idempotência por idempotency_key.
 *
 * v0.0.11 — MODO DE PRODUÇÃO ATIVO (homologação concluída: entrega física
 * confirmada no WhatsApp real). /pending passa a servir itens REAIS
 * (is_test = false) no horário programado; o fluxo de teste continua intacto
 * (mesmo /test, mesmas salvaguardas). Idempotência de reenvio: um item com
 * sent_at ou wa_message_id NUNCA volta para a fila, em nenhuma varredura —
 * nem na recuperação de reservas vencidas (o item confirmado fica em
 * 'processando' para revisão manual, como já fazia). O envio de teste segue
 * permitido em ambos os modos (is_test = true), inclusive em produção: é a
 * ferramenta de verificação pontual do administrador.
 * Resultado indeterminado nunca é reprocessado automaticamente;
 * enviado/entregue exigem ack real da biblioteca.
 */

// ---------------------------------------------------------------------------
// 1) Cron — materialização de agendamentos ativos na fila (a cada minuto)
// ---------------------------------------------------------------------------

cronAdd('materialize_schedules', '* * * * *', () => {
  const TZ = 'America/Sao_Paulo'
  const app = $app

  // "YYYY-MM-DD HH:MM:SS" no fuso de São Paulo — aritmética UTC-3 FIXA
  // (America/Sao_Paulo não tem horário de verão). NUNCA usar Intl aqui: o
  // JSVM do PocketBase não tem o objeto Intl e qualquer Intl.DateTimeFormat
  // derruba o cron inteiro com "ReferenceError: Intl is not defined".
  const spNow = (date) => {
    const d = new Date(date.getTime() - 3 * 3600000)
    const pad = (n) => String(n).padStart(2, '0')
    return (
      d.getUTCFullYear() +
      '-' +
      pad(d.getUTCMonth() + 1) +
      '-' +
      pad(d.getUTCDate()) +
      ' ' +
      pad(d.getUTCHours()) +
      ':' +
      pad(d.getUTCMinutes()) +
      ':' +
      pad(d.getUTCSeconds())
    )
  }

  // Converte "YYYY-MM-DD HH:MM:SS" em São Paulo para o instante UTC (UTC-3 fixo).
  const spToUtc = (dateStr) => {
    const m = String(dateStr)
      .slice(0, 19)
      .match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/)
    if (!m) return null
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + 3 * 3600000)
  }

  const parseUtc = (value) => {
    if (!value) return null
    const d = new Date(String(value).replace(' ', 'T').replace(/Z$/, '') + 'Z')
    return isNaN(d.getTime()) ? null : d
  }

  try {
    const nowSp = spNow(new Date())
    const today = nowSp.slice(0, 10)

    let schedules = []
    try {
      schedules = app.findRecordsByFilter(
        'schedules',
        'active = true && start_date <= "' + today + '"',
        '-created',
        500,
        0,
      )
    } catch (err) {
      console.warn('connector cron: falha ao listar agendamentos:', err)
      return
    }

    for (const sched of schedules) {
      const endDate = sched.getString('end_date', '')
      if (endDate && endDate < today) continue

      const freq = sched.getString('frequency', 'diario')
      const weekdays = sched.get('weekdays') || []
      if (freq === 'unico' && sched.getString('start_date', '') !== today) continue

      if (freq === 'semanal') {
        // Dia da semana em São Paulo (UTC-3 fixo) — sem Intl (indisponível no JSVM).
        const wd = new Date(Date.now() - 3 * 3600000).getUTCDay()
        if (!(weekdays || []).includes(wd)) continue
      }

      let timesRecords = []
      try {
        timesRecords = app.findRecordsByFilter(
          'schedule_times',
          'schedule = "' + sched.id + '"',
          'time',
          100,
          0,
        )
      } catch (_) {}
      if (!timesRecords.length) continue

      let message = null
      try {
        message = app.findRecordById('messages', sched.getString('message', ''))
      } catch (_) {}
      if (!message || !message.getBool('active', true)) continue

      let recips = []
      try {
        recips = app.findRecordsByFilter(
          'schedule_recipients',
          'schedule = "' + sched.id + '"',
          '',
          500,
          0,
        )
      } catch (_) {}
      if (!recips.length) continue

      // Resolve destinatários finais: contato direto, contatos do setor e da unidade.
      const contactIds = []
      const seen = {}
      const push = (id) => {
        if (id && !seen[id]) {
          seen[id] = true
          contactIds.push(id)
        }
      }
      const sectorIds = []
      const unitIds = []
      for (const r of recips) {
        const type = r.getString('recipient_type', 'contact')
        if (type === 'contact') push(r.getString('contact', ''))
        else if (type === 'sector' && r.getString('sector', ''))
          sectorIds.push(r.getString('sector', ''))
        else if (type === 'unit' && r.getString('unit', '')) unitIds.push(r.getString('unit', ''))
      }
      for (const sid of sectorIds) {
        let sector = null
        try {
          sector = app.findRecordById('sectors', sid)
        } catch (_) {}
        if (!sector || !sector.getBool('active', true)) continue
        let contacts = []
        try {
          contacts = app.findRecordsByFilter(
            'contacts',
            'sector = "' + sid + '" && active = true',
            '',
            500,
            0,
          )
        } catch (_) {}
        for (const c of contacts) push(c.id)
      }
      for (const uid of unitIds) {
        let unit = null
        try {
          unit = app.findRecordById('units', uid)
        } catch (_) {}
        if (!unit || !unit.getBool('active', true)) continue
        let contacts = []
        try {
          contacts = app.findRecordsByFilter(
            'contacts',
            'unit = "' + uid + '" && active = true',
            '',
            500,
            0,
          )
        } catch (_) {}
        for (const c of contacts) push(c.id)
      }
      if (!contactIds.length) continue

      const hours = {}
      for (const tr of timesRecords) {
        const hm = tr.getString('time', '').slice(0, 5)
        if (/^\d{2}:\d{2}$/.test(hm)) hours[hm] = true
      }

      for (const hm of Object.keys(hours)) {
        const scheduledAt = `${today} ${hm}:00`
        const schedUtc = spToUtc(scheduledAt)
        if (!schedUtc) continue
        // Janela de tolerância: materializa ocorrências atrasadas há menos de 24h.
        const ageMinutes = (Date.now() - schedUtc.getTime()) / 60000
        if (ageMinutes < -1 || ageMinutes > 1440) continue

        for (const contactId of contactIds) {
          let contact = null
          try {
            contact = app.findRecordById('contacts', contactId)
          } catch (_) {}
          if (!contact || !contact.getBool('active', true)) continue

          const idempotencyKey =
            'sched_' + sched.id + '_' + contactId + '_' + scheduledAt.replace(/[^0-9]/g, '')

          // Idempotência: checagem defensiva + índice unique em idempotency_key.
          try {
            app.findFirstRecordByFilter('queue_items', 'idempotency_key = "' + idempotencyKey + '"')
            continue // já materializada
          } catch (_) {}

          const rec = new Record(app.findCollectionByNameOrId('queue_items'))
          rec.set('schedule', sched.id)
          rec.set('message', sched.getString('message', ''))
          rec.set('contact', contactId)
          rec.set('recipient_name', contact.getString('name', ''))
          rec.set('recipient_phone', contact.getString('phone', ''))
          rec.set('unit', contact.getString('unit', ''))
          rec.set('sector', contact.getString('sector', ''))
          rec.set('message_title', message.getString('title', ''))
          rec.set('content_snapshot', message.getString('content', ''))
          rec.set('scheduled_at', scheduledAt)
          rec.set('status', 'programado')
          rec.set('attempts', 0)
          rec.set('max_attempts', 3)
          rec.set('is_test', false)
          rec.set('idempotency_key', idempotencyKey)
          try {
            app.save(rec)
          } catch (saveErr) {
            // Corrida com a geração no painel: índice unique — ignora duplicados.
            if (!String(saveErr).includes('UNIQUE')) {
              console.warn('connector cron: falha ao materializar ocorrência:', saveErr)
            }
          }
        }
      }
    }

    // Telemetria + verificação de heartbeat do conector local.
    let cfg = null
    try {
      cfg = app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {}
    if (cfg) {
      let pending = 0
      let failed = 0
      let nextSend = ''
      try {
        pending = app.countRecords('queue_items', "status = 'programado' || status = 'processando'")
      } catch (_) {}
      try {
        failed = app.countRecords('queue_items', "status = 'falhou'")
      } catch (_) {}
      try {
        const upcoming = app.findRecordsByFilter(
          'queue_items',
          "status = 'programado'",
          'scheduled_at',
          1,
          0,
        )
        if (upcoming.length) nextSend = upcoming[0].getString('scheduled_at', '')
      } catch (_) {}
      cfg.set('connector_pending_count', pending)
      cfg.set('connector_failed_count', failed)
      cfg.set('connector_next_send_at', nextSend)

      // Marca conector offline se o heartbeat passou de 5 minutos.
      const hb = parseUtc(cfg.getString('connector_heartbeat_at', ''))
      if (
        cfg.getString('connector_status', '') === 'online' &&
        (!hb || Date.now() - hb.getTime() > 5 * 60000)
      ) {
        cfg.set('connector_status', 'offline')
        if (cfg.getString('connector_whatsapp_status', '') === 'conectado') {
          cfg.set('connector_whatsapp_status', 'desconectado')
        }
      }
      app.save(cfg)
    }
  } catch (err) {
    console.warn('connector cron error:', err)
  }
})

// ---------------------------------------------------------------------------
// 2) GET /pending — fila pendente para o conector local
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/mhmixx/connector/pending',
  (e) => {
    // v0.0.9 — chave aceita de TODAS as fontes (header, body JSON e query),
    // nesta ordem; apenas a VALIDAÇÃO continua idêntica (sha256 x hash).
    const ri = e.requestInfo()
    const headers = ri.headers || {}
    const bodyData = ri.body || {}
    const headerKey = String(
      headers['x-integration-key'] || headers['X-Integration-Key'] || '',
    ).trim()
    const bodyKey = String(bodyData.integration_key || bodyData.key || '').trim()
    let queryKey = ''
    try {
      const q = ri.query
      if (q) {
        if (typeof q.Get === 'function') queryKey = String(q.Get('integration_key') || '').trim()
        else if (q.integration_key !== undefined && q.integration_key !== null) {
          queryKey = String(
            Array.isArray(q.integration_key) ? q.integration_key[0] || '' : q.integration_key,
          ).trim()
        }
      }
    } catch (_) {
      queryKey = ''
    }
    const provided = headerKey || bodyKey || queryKey
    const keySource = headerKey ? 'header' : bodyKey ? 'body' : queryKey ? 'query' : ''
    let cfg = null
    try {
      cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {}
    // Diagnóstico do 401 SEM expor segredo: loga a RAZÃO da rejeição e no
    // máximo o PREFIXO de 6 caracteres da chave recebida e do hash guardado.
    const stored = cfg ? cfg.getString('integration_key', '') : ''
    const prefixOf = (v) => (v ? String(v).slice(0, 6) : '(ausente)')
    const unauthorized = (reason) => {
      console.warn('connector pending: chave REJEITADA — ' + reason)
      return e.json(401, { error: 'Chave de integração inválida ou não configurada.' })
    }
    if (!cfg || !stored) {
      return unauthorized(
        'hash da chave ausente no banco (prefixo recebido: ' + prefixOf(provided) + ')',
      )
    }
    if (!provided) {
      return unauthorized(
        'chave ausente no request — nenhum header X-Integration-Key, campo body integration_key/key ou query param integration_key',
      )
    }
    if (stored !== provided && $security.sha256(provided) !== stored) {
      const looksHash = /^[0-9a-f]{64}$/.test(String(provided))
      return unauthorized(
        'chave recebida via ' +
          (keySource || 'fonte desconhecida') +
          ' mas sem correspondência — sha256 da chave não bate com o hash guardado (prefixo recebido: ' +
          prefixOf(provided) +
          ', prefixo guardado: ' +
          stored.slice(0, 6) +
          (looksHash
            ? '; o valor recebido parece ser o PRÓPRIO HASH — o config.json embutiu o hash em vez da chave pura; gere uma nova chave e baixe o pacote de novo'
            : ''),
      )
    }
    console.log(
      'connector pending: chave ACEITA (via ' + keySource + ', prefixo ' + prefixOf(provided) + ')',
    )

    const nowIso = () => new Date().toISOString().replace('T', ' ').replace('Z', '') + 'Z'

    // RECUPERAÇÃO de reservas vencidas. Sem confirmação de envio (sem sent_at e
    // sem wa_message_id) o item volta para 'programado' e é entregue de novo na
    // varredura. Com envio confirmado fica em 'processando' para revisão manual
    // (evita mensagem duplicada no WhatsApp). Cada item é tratado isoladamente.
    try {
      const stuck = e.app.findRecordsByFilter(
        'queue_items',
        "status = 'processando' && reserved_until != ''",
        '',
        100,
        0,
      )
      for (const s of stuck) {
        try {
          let until = null
          const raw = s.getString('reserved_until', '')
          if (raw) {
            const d = new Date(String(raw).replace(' ', 'T').replace(/Z$/, '') + 'Z')
            if (!isNaN(d.getTime())) until = d
          }
          if (!until || Date.now() <= until.getTime() + 60000) continue
          const confirmed = !!s.getString('sent_at', '') || !!s.getString('wa_message_id', '')
          if (confirmed) {
            const msg = 'Reserva expirada com envio confirmado — revisão manual.'
            if (s.getString('last_error', '') === msg) continue
            s.set('last_error', msg)
          } else {
            s.set('status', 'programado')
            s.set('reserved_until', '')
            s.set('last_error', 'Reserva expirada sem resultado do conector — reenfileirada.')
          }
          e.app.save(s)
        } catch (errItem) {
          console.warn('connector pending: falha ao recuperar item travado:', errItem)
        }
      }
    } catch (_) {}

    // Itens de TESTE em 'falhou' voltam a fluir — com TETO de tentativas (5 no
    // total) e janela de 30 minutos desde a última atualização, para nunca
    // reenfileirar em loop infinito a cada varredura. Revive itens de teste
    // antigos travados com attempts >= max_attempts. Mensagens REAIS não são
    // reenfileiradas por esta varredura (falha real fica em 'falhou' para
    // revisão manual), e NENHUM item com sent_at/wa_message_id volta aqui.
    try {
      const failedTests = e.app.findRecordsByFilter(
        'queue_items',
        'status = "falhou" && is_test = true',
        'updated',
        10,
        0,
      )
      for (const f of failedTests) {
        if (f.getInt('attempts', 0) >= 5) continue
        // Idempotência absoluta: item com envio confirmado não reenfileira.
        if (f.getString('sent_at', '') || f.getString('wa_message_id', '')) continue
        const upRaw = f.getString('updated', '')
        if (!upRaw) continue
        const up = new Date(String(upRaw).replace(' ', 'T').replace(/Z$/, '') + 'Z')
        if (isNaN(up.getTime()) || Date.now() - up.getTime() < 30 * 60000) continue
        f.set('status', 'programado')
        e.app.save(f)
        console.log('connector pending: item de teste reenfileirado após falha (' + f.id + ')')
      }
    } catch (_) {}

    // "Agora" no fuso de São Paulo (UTC-3 fixo) como corte da fila — sem Intl
    // (o JSVM do PocketBase não tem o objeto Intl).
    const d = new Date(Date.now() - 3 * 3600000)
    const pad = (n) => String(n).padStart(2, '0')
    const cutoff =
      d.getUTCFullYear() +
      '-' +
      pad(d.getUTCMonth() + 1) +
      '-' +
      pad(d.getUTCDate()) +
      ' ' +
      pad(d.getUTCHours()) +
      ':' +
      pad(d.getUTCMinutes()) +
      ':' +
      pad(d.getUTCSeconds())

    // Filtro do modo de operação. No modo de testes, apenas mensagens de teste
    // (is_test = true) entram na fila do conector. No modo PRODUÇÃO servem-se
    // as mensagens reais E as de teste do administrador (ferramenta de
    // verificação pontual, mantida em qualquer modo desde a v0.0.11): um item
    // de teste criado pelo /test nasce com scheduled_at "agora" e PRECISA ser
    // servido imediatamente — sem isto ele ficava eternamente em 'programado'
    // no modo produção, pois o filtro is_test = false o excluía da varredura
    // (regressão corrigida aqui; mesmo comportamento do /reserve abaixo, que
    // sempre aceitou is_test = true em produção).
    const isTestFilter =
      cfg.getString('sending_mode', 'testes') === 'producao'
        ? '(is_test = false || is_test = true)'
        : 'is_test = true'
    const items = e.app.findRecordsByFilter(
      'queue_items',
      'status = "programado" && ' + isTestFilter + ' && scheduled_at <= "' + cutoff + '"',
      'scheduled_at',
      50,
      0,
    )
    const out = []
    for (const r of items) {
      // Idempotência ABSOLUTA de reenvio: item que já tem confirmação de envio
      // (wa_message_id) não é entregue de novo ao conector, nunca. Um item
      // 'programado' com ack registrado é um estado inválido (residual de
      // falha/reprocessamento) e é corrigido na hora para o status final.
      if (r.getString('wa_message_id', '')) {
        r.set('status', 'enviado')
        if (!r.getString('sent_at', '')) r.set('sent_at', nowIso())
        r.set('reserved_until', '')
        try {
          e.app.save(r)
          console.log('connector pending: item com ack reenviado a ' + r.id + ' → status enviado')
        } catch (fixErr) {
          console.warn('connector pending: falha ao corrigir item com ack:', fixErr)
        }
        continue
      }
      out.push({
        id: r.id,
        recipient_name: r.getString('recipient_name', ''),
        recipient_phone: r.getString('recipient_phone', ''),
        message_title: r.getString('message_title', ''),
        content: r.getString('content_snapshot', ''),
        scheduled_at: r.getString('scheduled_at', ''),
        attempts: r.getInt('attempts', 0),
        max_attempts: r.getInt('max_attempts', 3),
      })
    }
    return e.json(200, {
      items: out,
      sending_paused: cfg.getBool('sending_paused'),
      sending_mode: cfg.getString('sending_mode', 'testes'),
      server_time: nowIso(),
    })
  },
  // Sem requireAuth: a chave de integração é a credencial do conector.
)

// ---------------------------------------------------------------------------
// 3) POST /reserve — reserva atômica e idempotente de uma mensagem
// ---------------------------------------------------------------------------

routerAdd('POST', '/backend/v1/mhmixx/connector/reserve', (e) => {
  // v0.0.9 — chave aceita de TODAS as fontes (header, body JSON e query),
  // nesta ordem; apenas a VALIDAÇÃO continua idêntica (sha256 x hash).
  const ri = e.requestInfo()
  const headers = ri.headers || {}
  const bodyData = ri.body || {}
  const headerKey = String(
    headers['x-integration-key'] || headers['X-Integration-Key'] || '',
  ).trim()
  const bodyKey = String(bodyData.integration_key || bodyData.key || '').trim()
  let queryKey = ''
  try {
    const q = ri.query
    if (q) {
      if (typeof q.Get === 'function') queryKey = String(q.Get('integration_key') || '').trim()
      else if (q.integration_key !== undefined && q.integration_key !== null) {
        queryKey = String(
          Array.isArray(q.integration_key) ? q.integration_key[0] || '' : q.integration_key,
        ).trim()
      }
    }
  } catch (_) {
    queryKey = ''
  }
  const provided = headerKey || bodyKey || queryKey
  const keySource = headerKey ? 'header' : bodyKey ? 'body' : queryKey ? 'query' : ''
  let cfg = null
  try {
    cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
  } catch (_) {}
  // Diagnóstico do 401 SEM expor segredo: loga a RAZÃO da rejeição e no máximo
  // o PREFIXO de 6 caracteres da chave recebida e do hash guardado.
  const storedKey = cfg ? cfg.getString('integration_key', '') : ''
  const prefixOf = (v) => (v ? String(v).slice(0, 6) : '(ausente)')
  const unauthorized = (reason) => {
    console.warn('connector reserve: chave REJEITADA — ' + reason)
    return e.json(401, { error: 'Chave de integração inválida ou não configurada.' })
  }
  if (!cfg || !storedKey) {
    return unauthorized(
      'hash da chave ausente no banco (prefixo recebido: ' + prefixOf(provided) + ')',
    )
  }
  if (!provided) {
    return unauthorized(
      'chave ausente no request — nenhum header X-Integration-Key, campo body integration_key/key ou query param integration_key',
    )
  }
  if (storedKey !== provided && $security.sha256(provided) !== storedKey) {
    const looksHash = /^[0-9a-f]{64}$/.test(String(provided))
    return unauthorized(
      'chave recebida via ' +
        (keySource || 'fonte desconhecida') +
        ' mas sem correspondência — sha256 da chave não bate com o hash guardado (prefixo recebido: ' +
        prefixOf(provided) +
        ', prefixo guardado: ' +
        storedKey.slice(0, 6) +
        (looksHash
          ? '; o valor recebido parece ser o PRÓPRIO HASH — o config.json embutiu o hash em vez da chave pura; gere uma nova chave e baixe o pacote de novo'
          : ''),
    )
  }
  console.log(
    'connector reserve: chave ACEITA (via ' + keySource + ', prefixo ' + prefixOf(provided) + ')',
  )

  const body = e.requestInfo().body || {}
  const id = String(body.id || '')
  if (!id) return e.json(400, { error: 'id é obrigatório.' })

  // VERIFICAÇÃO 5 — pausa global: NENHUM envio é executado, nem de teste.
  if (cfg.getBool('sending_paused')) {
    return e.json(409, { error: 'Envios pausados globalmente pelo administrador.' })
  }

  let rec = null
  try {
    rec = e.app.findRecordById('queue_items', id)
  } catch (_) {
    return e.json(404, { error: 'Mensagem não encontrada.' })
  }
  if (rec.getString('status') !== 'programado') {
    return e.json(409, {
      error: 'Mensagem não está mais disponível (status: ' + rec.getString('status', '') + ').',
    })
  }

  // VERIFICAÇÃO 5 — modo de operação. Em 'testes', apenas mensagens de teste
  // criadas pelo Administrador geral (is_test = true) podem ser reservadas.
  // Em 'producao' (homologação concluída, migration 0006), os dois fluxos são
  // servidos: mensagens reais dos agendamentos e o envio de teste pontual do
  // administrador (ferramenta de verificação, mantida em qualquer modo).
  const isTestItem = rec.getBool('is_test', false)
  if (cfg.getString('sending_mode', 'testes') !== 'producao' && !isTestItem) {
    return e.json(409, {
      error:
        'Modo de testes: apenas mensagens de teste são permitidas. Ative o modo de envio na tela Integrações.',
    })
  }

  // Reserva atômica com lock de 10 minutos (expira e volta para a fila).
  const lockUntil =
    new Date(Date.now() + 10 * 60000).toISOString().replace('T', ' ').replace('Z', '') + 'Z'
  rec.set('status', 'processando')
  rec.set('reserved_until', lockUntil)
  rec.set('attempts', rec.getInt('attempts', 0) + 1)
  rec.set('last_error', '')
  try {
    e.app.save(rec)
  } catch (err) {
    return e.json(409, { error: 'Não foi possível reservar a mensagem (concorrência).' })
  }

  return e.json(200, {
    id: rec.id,
    recipient_name: rec.getString('recipient_name', ''),
    recipient_phone: rec.getString('recipient_phone', ''),
    message_title: rec.getString('message_title', ''),
    content: rec.getString('content_snapshot', ''),
    scheduled_at: rec.getString('scheduled_at', ''),
    lock_until: lockUntil,
  })
})

// ---------------------------------------------------------------------------
// 4) POST /result — registro do resultado da tentativa (ack real obrigatório)
// ---------------------------------------------------------------------------

routerAdd('POST', '/backend/v1/mhmixx/connector/result', (e) => {
  // v0.0.9 — chave aceita de TODAS as fontes (header, body JSON e query),
  // nesta ordem; apenas a VALIDAÇÃO continua idêntica (sha256 x hash).
  const ri = e.requestInfo()
  const headers = ri.headers || {}
  const bodyData = ri.body || {}
  const headerKey = String(
    headers['x-integration-key'] || headers['X-Integration-Key'] || '',
  ).trim()
  const bodyKey = String(bodyData.integration_key || bodyData.key || '').trim()
  let queryKey = ''
  try {
    const q = ri.query
    if (q) {
      if (typeof q.Get === 'function') queryKey = String(q.Get('integration_key') || '').trim()
      else if (q.integration_key !== undefined && q.integration_key !== null) {
        queryKey = String(
          Array.isArray(q.integration_key) ? q.integration_key[0] || '' : q.integration_key,
        ).trim()
      }
    }
  } catch (_) {
    queryKey = ''
  }
  const provided = headerKey || bodyKey || queryKey
  const keySource = headerKey ? 'header' : bodyKey ? 'body' : queryKey ? 'query' : ''
  let cfg = null
  try {
    cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
  } catch (_) {}
  // Diagnóstico do 401 SEM expor segredo: loga a RAZÃO da rejeição e no máximo
  // o PREFIXO de 6 caracteres da chave recebida e do hash guardado.
  const storedKey = cfg ? cfg.getString('integration_key', '') : ''
  const prefixOf = (v) => (v ? String(v).slice(0, 6) : '(ausente)')
  const unauthorized = (reason) => {
    console.warn('connector result: chave REJEITADA — ' + reason)
    return e.json(401, { error: 'Chave de integração inválida ou não configurada.' })
  }
  if (!cfg || !storedKey) {
    return unauthorized(
      'hash da chave ausente no banco (prefixo recebido: ' + prefixOf(provided) + ')',
    )
  }
  if (!provided) {
    return unauthorized(
      'chave ausente no request — nenhum header X-Integration-Key, campo body integration_key/key ou query param integration_key',
    )
  }
  if (storedKey !== provided && $security.sha256(provided) !== storedKey) {
    const looksHash = /^[0-9a-f]{64}$/.test(String(provided))
    return unauthorized(
      'chave recebida via ' +
        (keySource || 'fonte desconhecida') +
        ' mas sem correspondência — sha256 da chave não bate com o hash guardado (prefixo recebido: ' +
        prefixOf(provided) +
        ', prefixo guardado: ' +
        storedKey.slice(0, 6) +
        (looksHash
          ? '; o valor recebido parece ser o PRÓPRIO HASH — o config.json embutiu o hash em vez da chave pura; gere uma nova chave e baixe o pacote de novo'
          : ''),
    )
  }
  console.log(
    'connector result: chave ACEITA (via ' + keySource + ', prefixo ' + prefixOf(provided) + ')',
  )

  const nowIso = () => new Date().toISOString().replace('T', ' ').replace('Z', '') + 'Z'
  const body = e.requestInfo().body || {}
  const id = String(body.id || '')
  const outcome = String(body.outcome || '')
  const waMessageId = String(body.wa_message_id || '')
  const errorText = String(body.error || '').slice(0, 500)
  if (!id || !['enviado', 'entregue', 'falhou', 'indeterminado'].includes(outcome)) {
    return e.json(400, {
      error: 'id e outcome (enviado|entregue|falhou|indeterminado) são obrigatórios.',
    })
  }

  // Ack real obrigatório: enviado/entregue exigem o ID da mensagem da biblioteca.
  if ((outcome === 'enviado' || outcome === 'entregue') && !waMessageId) {
    return e.json(400, {
      error: 'wa_message_id (ack real da biblioteca) é obrigatório para enviado/entregue.',
    })
  }

  let rec = null
  try {
    rec = e.app.findRecordById('queue_items', id)
  } catch (_) {
    return e.json(404, { error: 'Mensagem não encontrada.' })
  }
  if (rec.getString('status') === 'cancelado') {
    return e.json(200, { ok: true, ignored: true })
  }
  // VERIFICAÇÃO 6 — transição Enviado → Entregue: o conector recebe o ack de
  // entrega depois e chama /result com outcome 'entregue' + o wa_message_id
  // real; o servidor só aceita essa transição a partir de 'enviado' (com o
  // mesmo wa_message_id) ou de 'processando' (ack que chegou antes do enviar).
  const currentStatus = rec.getString('status', '')
  if (outcome === 'entregue') {
    const matchesWaId =
      !rec.getString('wa_message_id', '') || rec.getString('wa_message_id', '') === waMessageId
    if (!matchesWaId || (currentStatus !== 'enviado' && currentStatus !== 'processando')) {
      return e.json(409, {
        error: 'Transição de entrega inválida a partir do status atual (' + currentStatus + ').',
      })
    }
  }
  if (outcome === 'enviado' && currentStatus === 'entregue') {
    return e.json(200, { ok: true, ignored: true, status: 'entregue' })
  }

  const attempts = rec.getInt('attempts', 0)
  const maxAttempts = rec.getInt('max_attempts', 3)
  // execution_log é campo JSON: o valor anterior é normalizado em array de
  // entradas (array, objeto, string JSON ou texto puro) antes de qualquer save.
  const prevRaw = rec.get('execution_log')
  let prevLog = []
  try {
    let v = prevRaw
    if (typeof v === 'string') v = v.trim() ? JSON.parse(v) : []
    if (Array.isArray(v)) prevLog = JSON.parse(JSON.stringify(v))
    else if (v && typeof v === 'object') prevLog = [JSON.parse(JSON.stringify(v))]
  } catch (_) {
    prevLog = [{ raw: String(prevRaw).slice(0, 1000) }]
  }
  const entry = { at: nowIso(), outcome, wa_message_id: waMessageId, error: errorText }
  rec.set('execution_log', prevLog.slice(-49).concat([entry]))
  // Grava o registro em TRÊS níveis — o save nunca sai daqui recusado por
  // validação de campo (em PocketBase, campo json recusa string contendo JSON;
  // precisa ser valor JSON real — array/objeto/null):
  //   1. registro completo, com o execution_log normalizado em array real;
  //   2. com só a entrada atual no log — caso o valor ANTERIOR esteja de alguma
  //      forma corrompido além da normalização;
  //   3. mínimo indispensável em um registro RECARREGADO do banco, sem NENHUM
  //      campo json: status, sent_at, wa_message_id, last_error, reserved_until
  //      (e delivered_at na entrega) — o estado da fila avança mesmo que
  //      qualquer campo opcional esteja recusando o valor.
  // Devolve '' em sucesso ou a causa do erro (nunca lança para fora da rota).
  const persist = () => {
    try {
      e.app.save(rec)
      return ''
    } catch (errSave) {
      console.warn(
        'connector result: gravação completa recusada — ' + String(errSave).slice(0, 200),
      )
      rec.set('execution_log', [entry])
      try {
        e.app.save(rec)
        return ''
      } catch (errAgain) {
        console.warn(
          'connector result: gravação com log mínimo recusada — ' + String(errAgain).slice(0, 200),
        )
        try {
          const min = e.app.findRecordById('queue_items', rec.id)
          min.set('status', rec.getString('status', ''))
          min.set('sent_at', rec.getString('sent_at', ''))
          min.set('wa_message_id', rec.getString('wa_message_id', ''))
          min.set('last_error', rec.getString('last_error', ''))
          min.set('reserved_until', '')
          if (outcome === 'entregue') min.set('delivered_at', rec.getString('delivered_at', ''))
          e.app.save(min)
          console.warn(
            'connector result: salvo o MÍNIMO indispensável (sem execution_log) — revisar o campo recusado.',
          )
          return ''
        } catch (errMin) {
          return String(errMin).slice(0, 300)
        }
      }
    }
  }

  if (outcome === 'indeterminado') {
    // Nunca reenviar automaticamente: fica em 'processando' para revisão manual.
    rec.set('status', 'processando')
    rec.set('last_error', errorText || 'Resultado indeterminado reportado pelo conector.')
    rec.set('reserved_until', '')
    const errInd = persist()
    if (errInd) return e.json(400, { error: 'Não foi possível gravar o resultado: ' + errInd })
    return e.json(200, { ok: true, status: 'processando' })
  }

  if (outcome === 'falhou') {
    rec.set('last_error', errorText || 'Falha reportada pelo conector.')
    // Itens de TESTE (is_test) têm limite próprio: o teste é disparado
    // manualmente pelo administrador e precisa de novas chances mesmo com
    // max_attempts = 1 — o teto é TEST_MAX_ATTEMPTS (5 tentativas no total).
    // Mensagens reais continuam presas ao max_attempts do registro.
    const TEST_MAX_ATTEMPTS = 5
    const limit = rec.getBool('is_test', false) ? TEST_MAX_ATTEMPTS : maxAttempts
    if (attempts >= limit) {
      rec.set('status', 'falhou')
    } else {
      rec.set('status', 'programado') // nova tentativa (apenas falha explícita)
    }
    rec.set('reserved_until', '')
    const errFail = persist()
    if (errFail) return e.json(400, { error: 'Não foi possível gravar o resultado: ' + errFail })
    return e.json(200, { ok: true, status: rec.getString('status', '') })
  }

  // enviado / entregue — somente com ack real (wa_message_id validado acima).
  // Enviado → Entregue (VERIFICAÇÃO 6): preserva sent_at original do envio.
  if (rec.getString('wa_message_id', '') && rec.getString('wa_message_id', '') !== waMessageId) {
    return e.json(409, { error: 'wa_message_id divergente do já registrado.' })
  }
  rec.set('wa_message_id', waMessageId)
  rec.set('last_error', '')
  rec.set('reserved_until', '')
  if (!rec.getString('sent_at', '')) rec.set('sent_at', nowIso())
  if (outcome === 'entregue') {
    rec.set('status', 'entregue')
    rec.set('delivered_at', nowIso())
  } else {
    rec.set('status', 'enviado')
  }
  const errSent = persist()
  if (errSent) return e.json(400, { error: 'Não foi possível gravar o resultado: ' + errSent })

  // Telemetria: última mensagem enviada.
  try {
    const cfgRec = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
    cfgRec.set('connector_last_message_at', nowIso())
    cfgRec.set('connector_last_message_to', rec.getString('recipient_phone', ''))
    e.app.save(cfgRec)
  } catch (_) {}

  return e.json(200, { ok: true, status: rec.getString('status', '') })
})

// ---------------------------------------------------------------------------
// 5) POST /heartbeat — status do conector e da conexão WhatsApp
// ---------------------------------------------------------------------------

routerAdd('POST', '/backend/v1/mhmixx/connector/heartbeat', (e) => {
  // v0.0.9 — chave aceita de TODAS as fontes (header, body JSON e query),
  // nesta ordem; apenas a VALIDAÇÃO continua idêntica (sha256 x hash).
  const ri = e.requestInfo()
  const headers = ri.headers || {}
  const bodyData = ri.body || {}
  const headerKey = String(
    headers['x-integration-key'] || headers['X-Integration-Key'] || '',
  ).trim()
  const bodyKey = String(bodyData.integration_key || bodyData.key || '').trim()
  let queryKey = ''
  try {
    const q = ri.query
    if (q) {
      if (typeof q.Get === 'function') queryKey = String(q.Get('integration_key') || '').trim()
      else if (q.integration_key !== undefined && q.integration_key !== null) {
        queryKey = String(
          Array.isArray(q.integration_key) ? q.integration_key[0] || '' : q.integration_key,
        ).trim()
      }
    }
  } catch (_) {
    queryKey = ''
  }
  const provided = headerKey || bodyKey || queryKey
  const keySource = headerKey ? 'header' : bodyKey ? 'body' : queryKey ? 'query' : ''
  let cfg = null
  try {
    cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
  } catch (_) {}
  // Diagnóstico do 401 SEM expor segredo: loga a RAZÃO da rejeição e no máximo
  // o PREFIXO de 6 caracteres da chave recebida e do hash guardado (o valor
  // completo da chave NUNCA vai para o log).
  const storedKey = cfg ? cfg.getString('integration_key', '') : ''
  const prefixOf = (v) => (v ? String(v).slice(0, 6) : '(ausente)')
  const unauthorized = (reason) => {
    console.warn('connector heartbeat: chave REJEITADA — ' + reason)
    return e.json(401, { error: 'Chave de integração inválida ou não configurada.' })
  }
  if (!cfg || !storedKey) {
    return unauthorized(
      'hash da chave ausente no banco (prefixo recebido: ' + prefixOf(provided) + ')',
    )
  }
  if (!provided) {
    return unauthorized(
      'chave ausente no request — nenhum header X-Integration-Key, campo body integration_key/key ou query param integration_key',
    )
  }
  if (storedKey !== provided && $security.sha256(provided) !== storedKey) {
    const looksHash = /^[0-9a-f]{64}$/.test(String(provided))
    return unauthorized(
      'chave recebida via ' +
        (keySource || 'fonte desconhecida') +
        ' mas sem correspondência — sha256 da chave não bate com o hash guardado (prefixo recebido: ' +
        prefixOf(provided) +
        ', prefixo guardado: ' +
        storedKey.slice(0, 6) +
        (looksHash
          ? '; o valor recebido parece ser o PRÓPRIO HASH — o config.json embutiu o hash em vez da chave pura; gere uma nova chave e baixe o pacote de novo'
          : ''),
    )
  }
  console.log(
    'connector heartbeat: chave ACEITA (via ' + keySource + ', prefixo ' + prefixOf(provided) + ')',
  )

  const nowIso = () => new Date().toISOString().replace('T', ' ').replace('Z', '') + 'Z'
  const body = e.requestInfo().body || {}
  const waStatus = String(body.whatsapp_status || '')
  const allowed = ['conectado', 'aguardando_qr', 'desconectado', 'inicializando']

  cfg.set('connector_heartbeat_at', nowIso())
  cfg.set('connector_status', 'online')
  if (allowed.includes(waStatus)) cfg.set('connector_whatsapp_status', waStatus)
  if (body.machine) cfg.set('connector_machine', String(body.machine).slice(0, 120))
  if (body.version) cfg.set('connector_version', String(body.version).slice(0, 40))
  if (waStatus === 'conectado' && body.sender_phone) {
    cfg.set('connector_sender_phone', String(body.sender_phone).slice(0, 40))
  }

  let pending = 0
  let failed = 0
  let nextSend = ''
  try {
    pending = e.app.countRecords('queue_items', "status = 'programado' || status = 'processando'")
  } catch (_) {}
  try {
    failed = e.app.countRecords('queue_items', "status = 'falhou'")
  } catch (_) {}
  try {
    const upcoming = e.app.findRecordsByFilter(
      'queue_items',
      "status = 'programado'",
      'scheduled_at',
      1,
      0,
    )
    if (upcoming.length) nextSend = upcoming[0].getString('scheduled_at', '')
  } catch (_) {}
  cfg.set('connector_pending_count', pending)
  cfg.set('connector_failed_count', failed)
  cfg.set('connector_next_send_at', nextSend)
  e.app.save(cfg)

  return e.json(200, {
    ok: true,
    sending_paused: cfg.getBool('sending_paused'),
    sending_mode: cfg.getString('sending_mode', 'testes'),
    server_time: nowIso(),
  })
})

// ---------------------------------------------------------------------------
// 5b) POST /key — gera (ou regenera) a chave de integração do conector local.
// A chave em TEXTO PURO existe apenas nesta resposta: o backend guarda só o
// hash SHA-256. O pacote ZIP baixado na tela Integrações embute a chave pura
// no config.json — nunca o hash (o servidor compara sha256(enviada) com o
// hash guardado; embutir o hash fazia o heartbeat falhar com 401 sempre).
// ---------------------------------------------------------------------------

routerAdd('POST', '/backend/v1/mhmixx/connector/key', (e) => {
  if (!e.auth) return e.json(401, { error: 'Autenticação necessária.' })
  if (e.auth.getString('profile', '') !== 'admin_geral') {
    return e.json(403, { error: 'Apenas o Administrador geral pode gerar a chave de integração.' })
  }

  let cfg = null
  try {
    cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
  } catch (_) {}
  if (!cfg) return e.json(500, { error: 'Configuração de integração ausente.' })

  const raw = $security.randomString(64)
  cfg.set('integration_key', $security.sha256(raw))
  cfg.set('integration_key_created_at', new Date().toISOString())
  e.app.save(cfg)

  // Auditoria server-side da geração/rotação da chave.
  try {
    const audit = new Record(e.app.findCollectionByNameOrId('audit_logs'))
    audit.set('user', e.auth.id)
    audit.set('user_email', e.auth.getString('email', ''))
    audit.set('action', 'generate_integration_key')
    audit.set('entity', 'integrations_config')
    audit.set('entity_id', cfg.id)
    audit.set('details', { via: 'endpoint_connector_key' })
    e.app.save(audit)
  } catch (_) {}

  return e.json(200, {
    integration_key: raw,
    note: 'Guarde esta chave: ela não será exibida novamente. O backend guarda apenas o hash.',
  })
})

// ---------------------------------------------------------------------------
// 6) POST /test — envio de teste (usuário autenticado, apenas admin_geral)
// ---------------------------------------------------------------------------

routerAdd(
  'POST',
  '/backend/v1/mhmixx/connector/test',
  (e) => {
    if (!e.auth) return e.json(401, { error: 'Autenticação necessária.' })
    if (e.auth.getString('profile', '') !== 'admin_geral') {
      return e.json(403, { error: 'Apenas o Administrador geral pode enviar mensagem de teste.' })
    }

    // "Agora" em São Paulo (UTC-3 fixo) — sem Intl (indisponível no JSVM).
    const d = new Date(Date.now() - 3 * 3600000)
    const pad = (n) => String(n).padStart(2, '0')
    const nowSp =
      d.getUTCFullYear() +
      '-' +
      pad(d.getUTCMonth() + 1) +
      '-' +
      pad(d.getUTCDate()) +
      ' ' +
      pad(d.getUTCHours()) +
      ':' +
      pad(d.getUTCMinutes()) +
      ':' +
      pad(d.getUTCSeconds())

    let cfg = null
    try {
      cfg = e.app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {}
    if (!cfg) return e.json(500, { error: 'Configuração de integração ausente.' })
    if (!cfg.getString('integration_key', '')) {
      return e.json(400, {
        error: 'Gere a chave de integração antes de enviar uma mensagem de teste.',
      })
    }
    // VERIFICAÇÃO 5 — pausa global bloqueia TUDO, inclusive o envio de teste.
    if (cfg.getBool('sending_paused')) {
      return e.json(409, {
        error: 'Envios pausados pelo administrador. Retome os envios para testar.',
      })
    }

    const body = e.requestInfo().body || {}
    const contactId = String(body.contact_id || '')
    if (!contactId) return e.json(400, { error: 'contact_id é obrigatório.' })

    let contact = null
    try {
      contact = e.app.findRecordById('contacts', contactId)
    } catch (_) {
      return e.json(404, { error: 'Contato não encontrado.' })
    }

    const testText = String(
      body.text ||
        'MHMIXX CONNECT v0.0.6 — mensagem de teste do conector local de WhatsApp. Se você recebeu esta mensagem, a integração está funcionando.',
    ).slice(0, 1000)

    const rec = new Record(e.app.findCollectionByNameOrId('queue_items'))
    rec.set('recipient_name', contact.getString('name', ''))
    rec.set('recipient_phone', contact.getString('phone', ''))
    rec.set('unit', contact.getString('unit', ''))
    rec.set('sector', contact.getString('sector', ''))
    rec.set('message_title', '[TESTE] Conector local WhatsApp')
    rec.set('content_snapshot', testText)
    rec.set('scheduled_at', nowSp)
    rec.set('status', 'programado')
    rec.set('attempts', 0)
    rec.set('max_attempts', 1)
    rec.set('is_test', true)
    rec.set('idempotency_key', 'test_' + Date.now() + '_' + $security.randomString(6))
    e.app.save(rec)

    // Auditoria server-side do envio de teste.
    try {
      const audit = new Record(e.app.findCollectionByNameOrId('audit_logs'))
      audit.set('user', e.auth.id)
      audit.set('user_email', e.auth.getString('email', ''))
      audit.set('action', 'test_send')
      audit.set('entity', 'queue_items')
      audit.set('entity_id', rec.id)
      audit.set('details', {
        contact: contact.getString('name', ''),
        phone: contact.getString('phone', ''),
        text: testText,
      })
      e.app.save(audit)
    } catch (_) {}

    return e.json(200, {
      ok: true,
      queue_item_id: rec.id,
      note: 'O envio de teste é despachado mesmo no modo de testes. Aguarde o conector local processá-lo.',
    })
  },
  $apis.requireAuth(),
)
