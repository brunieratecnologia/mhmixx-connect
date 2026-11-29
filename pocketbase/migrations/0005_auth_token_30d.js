// 0005 — Sessão de 30 dias: duração do authToken da coleção users.
// A tela Login passa a oferecer "Manter conectado" (marcado por padrão): quando
// marcado, o authWithPassword recebe duration=2592000 (30 dias, em SEGUNDOS).
// Este ajuste alinha o limite MÁXIMO da coleção a 30 dias — sem ele, tokens
// com duration > limite são rejeitados pelo PocketBase na geração.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('users')
    col.authToken.duration = 2592000 // 30 dias em segundos
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('users')
    col.authToken.duration = 1209600 // padrão do PocketBase: 14 dias
    app.save(col)
  },
)
