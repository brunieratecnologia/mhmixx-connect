migrate(
  (app) => {
    // 1. Seed initial admin user
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    let adminUser = null
    try {
      adminUser = app.findAuthRecordByEmail('_pb_users_auth_', 'admin@mhmixx.com.br')
    } catch (_) {
      adminUser = new Record(users)
      adminUser.setEmail('admin@mhmixx.com.br')
      adminUser.setPassword('MHmixx@2025!')
      adminUser.setVerified(true)
      adminUser.set('name', 'Administrador MHMIXX')
      adminUser.set('profile', 'admin_geral')
      adminUser.set('active', true)
      app.save(adminUser)
    }

    // Also ensure andrebruniera@gmail.com is configured as admin_geral if exists or create
    try {
      const devAdmin = app.findAuthRecordByEmail('_pb_users_auth_', 'andrebruniera@gmail.com')
      devAdmin.set('profile', 'admin_geral')
      devAdmin.set('active', true)
      app.save(devAdmin)
    } catch (_) {
      const devAdmin = new Record(users)
      devAdmin.setEmail('andrebruniera@gmail.com')
      devAdmin.setPassword('Skip@Pass')
      devAdmin.setVerified(true)
      devAdmin.set('name', 'André Bruniera')
      devAdmin.set('profile', 'admin_geral')
      devAdmin.set('active', true)
      app.save(devAdmin)
    }

    // 2. Seed initial Units
    const unitsCol = app.findCollectionByNameOrId('units')
    const initialUnits = [
      {
        code: 'UN-01',
        name: 'Unidade 01 — Fábrica',
        description: 'Fábrica e matriz de processamento de açaí e frutas',
      },
      {
        code: 'UN-02',
        name: 'Unidade 02 — Canto do Mar',
        description: 'Filial Canto do Mar — distribuição e atendimento',
      },
      {
        code: 'UN-03',
        name: 'Unidade 03 — Topolândia',
        description: 'Filial Topolândia — centro de logística e vendas',
      },
    ]

    const unitRecords = {}
    for (const u of initialUnits) {
      try {
        const existing = app.findFirstRecordByData('units', 'code', u.code)
        unitRecords[u.code] = existing
      } catch (_) {
        const rec = new Record(unitsCol)
        rec.set('code', u.code)
        rec.set('name', u.name)
        rec.set('description', u.description)
        rec.set('active', true)
        app.save(rec)
        unitRecords[u.code] = rec
      }
    }

    // 3. Seed initial Sectors (vinculados às unidades)
    const sectorsCol = app.findCollectionByNameOrId('sectors')
    const initialSectors = [
      { name: 'Administração', unitCode: 'UN-01' },
      { name: 'Recepção', unitCode: 'UN-01' },
      { name: 'Financeiro', unitCode: 'UN-01' },
      { name: 'Comercial', unitCode: 'UN-01' },
      { name: 'Produção', unitCode: 'UN-01' },
      { name: 'Estoque', unitCode: 'UN-01' },
      { name: 'Expedição', unitCode: 'UN-01' },

      { name: 'Administração', unitCode: 'UN-02' },
      { name: 'Recepção', unitCode: 'UN-02' },
      { name: 'Comercial', unitCode: 'UN-02' },
      { name: 'Estoque', unitCode: 'UN-02' },

      { name: 'Administração', unitCode: 'UN-03' },
      { name: 'Comercial', unitCode: 'UN-03' },
      { name: 'Estoque', unitCode: 'UN-03' },
      { name: 'Expedição', unitCode: 'UN-03' },
    ]

    for (const s of initialSectors) {
      const unitRec = unitRecords[s.unitCode]
      if (!unitRec) continue
      try {
        app.findFirstRecordByFilter('sectors', `name = "${s.name}" && unit = "${unitRec.id}"`)
      } catch (_) {
        const rec = new Record(sectorsCol)
        rec.set('name', s.name)
        rec.set('unit', unitRec.id)
        rec.set('active', true)
        app.save(rec)
      }
    }

    // 4. Seed Mandatory First Message: "VERIFICAÇÃO DOS FREEZERS"
    const messagesCol = app.findCollectionByNameOrId('messages')
    const freezerTitle = 'VERIFICAÇÃO DOS FREEZERS'
    const freezerContent = `⚠️ ALERTA – VERIFICAÇÃO DOS FREEZERS

É OBRIGATÓRIO verificar TODOS OS FREEZERS.

Conferir atentamente:

1. Se todos estão ligados na tomada.
2. Se estão funcionando normalmente.
3. Se estão congelando e mantendo a temperatura adequada.
4. Se não apresentam barulhos ou sinais de defeito.
5. Se todos estão preservando corretamente os produtos.

ATENÇÃO: Não basta verificar se a luz está acesa. É necessário confirmar que o freezer está realmente funcionando e refrigerando.

Em caso de qualquer irregularidade, comunicar imediatamente o responsável.

A PREVENÇÃO EVITA PREJUÍZOS E A PERDA DE MERCADORIAS!

MHMIXX – COMPROMISSO COM A QUALIDADE.`

    try {
      app.findFirstRecordByData('messages', 'title', freezerTitle)
    } catch (_) {
      const freezerMsg = new Record(messagesCol)
      freezerMsg.set('title', freezerTitle)
      freezerMsg.set('category', 'Alertas')
      freezerMsg.set('content', freezerContent)
      freezerMsg.set('priority', 'Crítica')
      freezerMsg.set('active', true)
      if (adminUser) {
        freezerMsg.set('user_responsible', adminUser.id)
      }
      app.save(freezerMsg)
    }

    // 5. Seed integrations_config initial record: "NÃO CONFIGURADA", modo testes
    const integrationsCol = app.findCollectionByNameOrId('integrations_config')
    try {
      app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {
      const intRec = new Record(integrationsCol)
      intRec.set('key', 'main')
      intRec.set('maestro_endpoint', '')
      intRec.set('maestro_api_token', '')
      intRec.set('whatsapp_provider', '')
      intRec.set('sender_phone', '')
      intRec.set('connection_status', 'nao_configurada')
      intRec.set('last_execution_at', '')
      intRec.set('last_error', '')
      intRec.set('environment_mode', 'testes')
      intRec.set(
        'production_blocked_reason',
        'Modo de produção bloqueado até homologação da integração com Adapta Maestro e provedor WhatsApp.',
      )
      app.save(intRec)
    }
  },
  (app) => {
    // down logic is optional/safe cleanup
  },
)
