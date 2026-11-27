migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')

    if (!users.fields.getByName('profile')) {
      users.fields.add(
        new SelectField({
          name: 'profile',
          values: ['admin_geral', 'gestor_unidade', 'operador', 'visualizador'],
          maxSelect: 1,
          required: false,
        }),
      )
    }

    if (!users.fields.getByName('unit_id')) {
      users.fields.add(
        new TextField({
          name: 'unit_id',
          required: false,
        }),
      )
    }

    if (!users.fields.getByName('phone')) {
      users.fields.add(
        new TextField({
          name: 'phone',
          required: false,
        }),
      )
    }

    if (!users.fields.getByName('active')) {
      users.fields.add(
        new BoolField({
          name: 'active',
          required: false,
        }),
      )
    }

    // Let admins manage all, users manage themselves except profile
    users.listRule = "@request.auth.id != ''"
    users.viewRule = "@request.auth.id != ''"
    users.createRule = "@request.auth.profile = 'admin_geral'"
    users.updateRule =
      "@request.auth.profile = 'admin_geral' || (id = @request.auth.id && @request.body.profile:changed = false)"
    users.deleteRule = "@request.auth.profile = 'admin_geral'"

    app.save(users)
  },
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    try {
      users.fields.removeByName('profile')
    } catch (_) {}
    try {
      users.fields.removeByName('unit_id')
    } catch (_) {}
    try {
      users.fields.removeByName('phone')
    } catch (_) {}
    try {
      users.fields.removeByName('active')
    } catch (_) {}
    app.save(users)
  },
)
