/**
 * 0006 — LIBERAÇÃO DO MODO DE PRODUÇÃO
 *
 * A homologação do conector local foi concluída com sucesso: mensagens de
 * teste chegaram fisicamente nos celulares via WhatsApp real (whatsapp-web.js
 * no Windows, duplo check confirmado). Este migration:
 *   1. alterna integrations_config.sending_mode de 'testes' para 'producao'
 *      (a partir daqui /pending e /reserve servem as mensagens REAIS dos
 *      agendamentos, no fuso America/Sao_Paulo — UTC-3 fixo no JSVM);
 *   2. grava sending_enabled_at/by com a marcação da liberação automática;
 *   3. atualiza production_blocked_reason para o texto de modo produção
 *      (o motivo antigo descrevia o bloqueio que deixa de existir).
 *
 * Idempotente: roda como no-op se o modo já for 'producao'.
 */
migrate(
  (app) => {
    let main = null
    try {
      main = app.findFirstRecordByData('integrations_config', 'key', 'main')
    } catch (_) {}
    if (!main) return

    main.set('sending_mode', 'producao')

    const enabledAt = main.getString('sending_enabled_at', '')
    if (!enabledAt) {
      const d = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      // São Paulo = UTC-3 fixo (JSVM não tem Intl).
      const sp = new Date(d.getTime() - 3 * 3600000)
      main.set(
        'sending_enabled_at',
        sp.getUTCFullYear() +
          '-' +
          pad(sp.getUTCMonth() + 1) +
          '-' +
          pad(sp.getUTCDate()) +
          ' ' +
          pad(sp.getUTCHours()) +
          ':' +
          pad(sp.getUTCMinutes()) +
          ':' +
          pad(sp.getUTCSeconds()),
      )
      main.set(
        'sending_enabled_by',
        main.getString('sending_enabled_by') || 'liberacao_homologacao',
      )
    }

    main.set(
      'production_blocked_reason',
      'Modo de produção ativo: mensagens reais dos agendamentos são entregues pelo conector local no horário programado. O envio de teste continua disponível como verificação pontual.',
    )
    app.save(main)
  },
  (app) => {
    // Reverso: volta ao modo de testes e ao motivo original de bloqueio.
    try {
      const main = app.findFirstRecordByData('integrations_config', 'key', 'main')
      if (!main) return
      main.set('sending_mode', 'testes')
      main.set(
        'production_blocked_reason',
        'Modo de testes: envios reais bloqueados até o administrador ativar o modo de envio na tela Integrações.',
      )
      app.save(main)
    } catch (_) {}
  },
)
