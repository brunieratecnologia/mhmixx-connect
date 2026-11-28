/**
 * 0004 — Recursos do conector local Windows (v0.0.2)
 * - integrations_config: chave de integração do conector, pausa global de envios,
 *   modo de envio (testes/producao), heartbeat e telemetria do conector local.
 * - queue_items: flag is_test (envio de teste não afeta o modo de envio global).
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('integrations_config')

    if (!col.fields.getByName('integration_key')) {
      col.fields.add(new TextField({ name: 'integration_key', required: false, max: 128 }))
    }
    if (!col.fields.getByName('integration_key_created_at')) {
      col.fields.add(new TextField({ name: 'integration_key_created_at', required: false }))
    }
    if (!col.fields.getByName('integration_key_rotated_at')) {
      col.fields.add(new TextField({ name: 'integration_key_rotated_at', required: false }))
    }
    if (!col.fields.getByName('sending_paused')) {
      col.fields.add(new BoolField({ name: 'sending_paused', required: false }))
    }
    if (!col.fields.getByName('sending_mode')) {
      col.fields.add(
        new SelectField({ name: 'sending_mode', values: ['testes', 'producao'], maxSelect: 1 }),
      )
    }
    if (!col.fields.getByName('sending_enabled_at')) {
      col.fields.add(new TextField({ name: 'sending_enabled_at', required: false }))
    }
    if (!col.fields.getByName('sending_enabled_by')) {
      col.fields.add(new TextField({ name: 'sending_enabled_by', required: false }))
    }
    if (!col.fields.getByName('connector_heartbeat_at')) {
      col.fields.add(new TextField({ name: 'connector_heartbeat_at', required: false }))
    }
    if (!col.fields.getByName('connector_status')) {
      col.fields.add(
        new SelectField({
          name: 'connector_status',
          values: ['online', 'offline', 'desconhecido'],
          maxSelect: 1,
        }),
      )
    }
    if (!col.fields.getByName('connector_version')) {
      col.fields.add(new TextField({ name: 'connector_version', required: false }))
    }
    if (!col.fields.getByName('connector_machine')) {
      col.fields.add(new TextField({ name: 'connector_machine', required: false }))
    }
    if (!col.fields.getByName('connector_last_message_at')) {
      col.fields.add(new TextField({ name: 'connector_last_message_at', required: false }))
    }
    if (!col.fields.getByName('connector_last_message_to')) {
      col.fields.add(new TextField({ name: 'connector_last_message_to', required: false }))
    }
    if (!col.fields.getByName('connector_next_send_at')) {
      col.fields.add(new TextField({ name: 'connector_next_send_at', required: false }))
    }
    if (!col.fields.getByName('connector_pending_count')) {
      col.fields.add(new NumberField({ name: 'connector_pending_count', onlyInt: true }))
    }
    if (!col.fields.getByName('connector_failed_count')) {
      col.fields.add(new NumberField({ name: 'connector_failed_count', onlyInt: true }))
    }
    if (!col.fields.getByName('connector_whatsapp_status')) {
      col.fields.add(
        new SelectField({
          name: 'connector_whatsapp_status',
          values: ['conectado', 'aguardando_qr', 'desconectado', 'inicializando', 'desconhecido'],
          maxSelect: 1,
        }),
      )
    }
    if (!col.fields.getByName('connector_sender_phone')) {
      col.fields.add(new TextField({ name: 'connector_sender_phone', required: false }))
    }

    app.save(col)

    const queue = app.findCollectionByNameOrId('queue_items')
    if (!queue.fields.getByName('is_test')) {
      queue.fields.add(new BoolField({ name: 'is_test', required: false }))
    }
    if (!queue.fields.getByName('reserved_until')) {
      queue.fields.add(new TextField({ name: 'reserved_until', required: false }))
    }
    if (!queue.fields.getByName('wa_message_id')) {
      queue.fields.add(new TextField({ name: 'wa_message_id', required: false }))
    }
    app.save(queue)

    // Seed defensivo: registro "main" e defaults do modo de homologação.
    let main = null
    try {
      main = app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {}
    if (!main) {
      main = new Record(app.findCollectionByNameOrId('integrations_config'))
      main.set('key', 'main')
    }
    main.set('environment_mode', main.getString('environment_mode') || 'testes')
    main.set('sending_mode', main.getString('sending_mode') || 'testes')
    main.set('sending_paused', main.getBool('sending_paused'))
    main.set('connector_status', main.getString('connector_status') || 'desconhecido')
    main.set(
      'connector_whatsapp_status',
      main.getString('connector_whatsapp_status') || 'desconhecido',
    )
    main.set(
      'production_blocked_reason',
      'Modo de testes: envios reais bloqueados até o administrador ativar o modo de envio na tela Integrações.',
    )
    app.save(main)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('integrations_config')
      const names = [
        'integration_key',
        'integration_key_created_at',
        'integration_key_rotated_at',
        'sending_paused',
        'sending_mode',
        'sending_enabled_at',
        'sending_enabled_by',
        'connector_heartbeat_at',
        'connector_status',
        'connector_version',
        'connector_machine',
        'connector_last_message_at',
        'connector_last_message_to',
        'connector_next_send_at',
        'connector_pending_count',
        'connector_failed_count',
        'connector_whatsapp_status',
        'connector_sender_phone',
      ]
      for (const n of names) {
        const f = col.fields.getByName(n)
        if (f) col.fields.removeByName(n)
      }
      app.save(col)
    } catch (_) {}
    try {
      const queue = app.findCollectionByNameOrId('queue_items')
      for (const n of ['is_test', 'reserved_until', 'wa_message_id']) {
        const f = queue.fields.getByName(n)
        if (f) queue.fields.removeByName(n)
      }
      app.save(queue)
    } catch (_) {}
  },
)
