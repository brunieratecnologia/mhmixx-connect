migrate(
  (app) => {
    // 1. units
    const units = new Collection({
      name: 'units',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.profile = 'admin_geral'",
      updateRule: "@request.auth.profile = 'admin_geral'",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'code', type: 'text', required: true },
        { name: 'name', type: 'text', required: true },
        { name: 'description', type: 'text', required: false },
        { name: 'active', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_units_code ON units (code)'],
    })
    app.save(units)

    const unitsId = units.id

    // 2. sectors
    const sectors = new Collection({
      name: 'sectors',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || (@request.auth.profile = 'gestor_unidade' && @request.auth.unit_id = unit)",
      updateRule:
        "@request.auth.profile = 'admin_geral' || (@request.auth.profile = 'gestor_unidade' && @request.auth.unit_id = unit)",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'name', type: 'text', required: true },
        {
          name: 'unit',
          type: 'relation',
          required: true,
          collectionId: unitsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'active', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_sectors_unit ON sectors (unit)'],
    })
    app.save(sectors)

    const sectorsId = sectors.id

    // 3. contacts
    const contacts = new Collection({
      name: 'contacts',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'phone', type: 'text', required: true },
        {
          name: 'unit',
          type: 'relation',
          required: true,
          collectionId: unitsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'sector',
          type: 'relation',
          required: true,
          collectionId: sectorsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'role_title', type: 'text', required: false },
        { name: 'notes', type: 'text', required: false },
        { name: 'active', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_contacts_phone ON contacts (phone)',
        'CREATE INDEX idx_contacts_unit ON contacts (unit)',
        'CREATE INDEX idx_contacts_sector ON contacts (sector)',
      ],
    })
    app.save(contacts)

    // 4. messages (library)
    const messages = new Collection({
      name: 'messages',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'category', type: 'text', required: true },
        { name: 'content', type: 'text', required: true },
        {
          name: 'priority',
          type: 'select',
          values: ['Baixa', 'Média', 'Alta', 'Crítica'],
          maxSelect: 1,
          required: true,
        },
        { name: 'active', type: 'bool', required: false },
        {
          name: 'user_responsible',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'attachment_type', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_messages_category ON messages (category)',
        'CREATE INDEX idx_messages_priority ON messages (priority)',
      ],
    })
    app.save(messages)

    const messagesId = messages.id

    // 5. schedules
    const schedules = new Collection({
      name: 'schedules',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'name', type: 'text', required: true },
        {
          name: 'message',
          type: 'relation',
          required: true,
          collectionId: messagesId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'frequency',
          type: 'select',
          values: ['unico', 'diario', 'semanal'],
          maxSelect: 1,
          required: true,
        },
        { name: 'weekdays', type: 'json', required: false }, // [0,1,2,3,4,5,6] (0=Dom, 6=Sab)
        { name: 'start_date', type: 'text', required: true }, // YYYY-MM-DD
        { name: 'end_date', type: 'text', required: false }, // YYYY-MM-DD
        { name: 'active', type: 'bool', required: false },
        { name: 'immediate', type: 'bool', required: false },
        {
          name: 'user_responsible',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'unit_scope',
          type: 'relation',
          required: false,
          collectionId: unitsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_schedules_active ON schedules (active)'],
    })
    app.save(schedules)

    const schedulesId = schedules.id

    // 6. schedule_times
    const scheduleTimes = new Collection({
      name: 'schedule_times',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      deleteRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      fields: [
        {
          name: 'schedule',
          type: 'relation',
          required: true,
          collectionId: schedulesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'time', type: 'text', required: true }, // HH:MM
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_schedtimes_sched ON schedule_times (schedule)'],
    })
    app.save(scheduleTimes)

    // 7. schedule_recipients
    const contactsId = contacts.id
    const scheduleRecipients = new Collection({
      name: 'schedule_recipients',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      deleteRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      fields: [
        {
          name: 'schedule',
          type: 'relation',
          required: true,
          collectionId: schedulesId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'recipient_type',
          type: 'select',
          values: ['contact', 'sector', 'unit'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'contact',
          type: 'relation',
          required: false,
          collectionId: contactsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'sector',
          type: 'relation',
          required: false,
          collectionId: sectorsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'unit',
          type: 'relation',
          required: false,
          collectionId: unitsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_schedrecip_sched ON schedule_recipients (schedule)'],
    })
    app.save(scheduleRecipients)

    // 8. queue_items (persistent dispatch queue)
    const queueItems = new Collection({
      name: 'queue_items',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.profile = 'admin_geral' || @request.auth.profile = 'gestor_unidade' || @request.auth.profile = 'operador'",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        {
          name: 'schedule',
          type: 'relation',
          required: false,
          collectionId: schedulesId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'message',
          type: 'relation',
          required: false,
          collectionId: messagesId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'contact',
          type: 'relation',
          required: false,
          collectionId: contactsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'recipient_name', type: 'text', required: true },
        { name: 'recipient_phone', type: 'text', required: true },
        {
          name: 'unit',
          type: 'relation',
          required: false,
          collectionId: unitsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'sector',
          type: 'relation',
          required: false,
          collectionId: sectorsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'message_title', type: 'text', required: true },
        { name: 'content_snapshot', type: 'text', required: true },
        { name: 'scheduled_at', type: 'text', required: true }, // ISO or YYYY-MM-DD HH:mm:ss in America/Sao_Paulo
        {
          name: 'status',
          type: 'select',
          values: [
            'programado',
            'pendente',
            'processando',
            'aceito',
            'enviado',
            'entregue',
            'falhou',
            'cancelado',
          ],
          maxSelect: 1,
          required: true,
        },
        { name: 'attempts', type: 'number', required: false },
        { name: 'max_attempts', type: 'number', required: false },
        { name: 'idempotency_key', type: 'text', required: false },
        { name: 'locked_at', type: 'text', required: false },
        { name: 'locked_by', type: 'text', required: false },
        { name: 'last_error', type: 'text', required: false },
        { name: 'sent_at', type: 'text', required: false },
        { name: 'delivered_at', type: 'text', required: false },
        { name: 'execution_log', type: 'json', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_queue_status_sched ON queue_items (status, scheduled_at)',
        'CREATE INDEX idx_queue_sched ON queue_items (schedule)',
        "CREATE UNIQUE INDEX idx_queue_idempotency ON queue_items (idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key != ''",
      ],
    })
    app.save(queueItems)

    // 9. integrations_config
    const integrationsConfig = new Collection({
      name: 'integrations_config',
      type: 'base',
      listRule: "@request.auth.profile = 'admin_geral'",
      viewRule: "@request.auth.profile = 'admin_geral'",
      createRule: "@request.auth.profile = 'admin_geral'",
      updateRule: "@request.auth.profile = 'admin_geral'",
      deleteRule: "@request.auth.profile = 'admin_geral'",
      fields: [
        { name: 'key', type: 'text', required: true },
        { name: 'maestro_endpoint', type: 'text', required: false },
        { name: 'maestro_api_token', type: 'text', required: false }, // stored masked or internal
        { name: 'whatsapp_provider', type: 'text', required: false },
        { name: 'sender_phone', type: 'text', required: false },
        { name: 'connection_status', type: 'text', required: false }, // "nao_configurada", "conectado", "erro"
        { name: 'last_execution_at', type: 'text', required: false },
        { name: 'last_error', type: 'text', required: false },
        {
          name: 'environment_mode',
          type: 'select',
          values: ['testes', 'producao'],
          maxSelect: 1,
          required: true,
        },
        { name: 'production_blocked_reason', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_integrations_key ON integrations_config (key)'],
    })
    app.save(integrationsConfig)

    // 10. audit_logs
    const auditLogs = new Collection({
      name: 'audit_logs',
      type: 'base',
      listRule: "@request.auth.profile = 'admin_geral'",
      viewRule: "@request.auth.profile = 'admin_geral'",
      createRule: "@request.auth.id != ''",
      updateRule: null, // immutable
      deleteRule: null, // immutable
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'user_email', type: 'text', required: false },
        { name: 'action', type: 'text', required: true },
        { name: 'entity', type: 'text', required: true },
        { name: 'entity_id', type: 'text', required: false },
        { name: 'details', type: 'json', required: false },
        { name: 'ip_address', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_audit_created ON audit_logs (created DESC)',
        'CREATE INDEX idx_audit_entity ON audit_logs (entity)',
      ],
    })
    app.save(auditLogs)
  },
  (app) => {
    const collections = [
      'audit_logs',
      'integrations_config',
      'queue_items',
      'schedule_recipients',
      'schedule_times',
      'schedules',
      'messages',
      'contacts',
      'sectors',
      'units',
    ]
    for (const name of collections) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
