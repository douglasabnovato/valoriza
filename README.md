> **Projeto de estudo (N1).** Estado conferido em 09/12/2026. API sem publicação no ar: rode localmente (seção "Como executar"). Critérios em [docs/MVP.md](docs/MVP.md).

## Estado e próximos passos (ciclo de 15/11/2026, conferido em 09/12/2026)

Sem link publicado: o endereço antigo estava fora do ar em 31/10/2026, e a decisão de publicar está em [#16](https://github.com/douglasabnovato/valoriza/issues/16).

Critérios do MVP (N1): 8 de 10 aplicáveis atendidos em 09/12/2026, Finalizado: sim. O critério 8 voltou ao denominador como Parcial: numa API sem tela, ele é avaliado por erros legíveis em português, contrato OpenAPI testado e códigos coerentes, e a regra está em decisão no engenharia ([docs/MVP.md](docs/MVP.md)). A `main` exige PR e o job `raiz` do CI verde. Os alertas do Dependabot estão ligados; em 09/12/2026 há 1 aberto, o `glob` de desenvolvimento (nº 1, médio), sem decisão. O critério 9 segue Parcial pelo banco no histórico (#11) e por esse alerta.

**O que foi feito**

- 07/12/2026: o mesmo elogio só 1 vez por dia, com 429 ([#14](https://github.com/douglasabnovato/valoriza/issues/14), PR #36), e o Express 5 com o Node 22 ([#33](https://github.com/douglasabnovato/valoriza/issues/33), PR #39), na `main` pelo PR #38; 21 testes.
- 16/11/2026: critério 8 avaliado pela API: `tests/erros.test.ts` confere que todo erro (400, 401, 403, 404, 409, 413, 422 e 500) responde `{ error }` em português e com status descrito no OpenAPI; corpo acima de 10 kB passou a responder 413.
- 15/11/2026: listagens de elogios com paginação (#13); API descrita em [docs/openapi.yaml](docs/openapi.yaml), com teste que confere todas as rotas (#15); hipótese com meta.
- 10/11/2026: conferência do banco antigo que segue no histórico, sem imprimir valores: há e-mails que podem ser reais, então a decisão fica com o responsável (#11). Critérios 2 e 10 revistos pelas decisões D1 e D3.
- `main` protegida pelo ruleset `principal-protegida` (10/11/2026).
- Admin não se autoconcede, segredo do JWT fora do código e senha fora das respostas (PR #6, #7).
- TypeORM atual, JWT atualizado e banco SQLite fora do Git (PR #9, #10).
- Rascunhos `testtypescript.*` com e-mail pessoal removidos, e pacote `uuid` trocado pelo `crypto.randomUUID` do Node: `npm audit --omit=dev` sem alertas (PR #17).
- Rota nova `GET /users/compliments/summary`: elogios recebidos por valor, com testes (PR #17).

**O que queremos fazer**

- [#11](https://github.com/douglasabnovato/valoriza/issues/11) Decidir o que fazer com o banco de 9 usuários que segue no histórico (responsável).
- [#37](https://github.com/douglasabnovato/valoriza/issues/37) Índice único por dia no banco para o limite da #14 (responsável: a migração apaga repetidos).
- [#16](https://github.com/douglasabnovato/valoriza/issues/16) Decidir a publicação da API no Render (responsável).
- [#22](https://github.com/douglasabnovato/valoriza/issues/22) Alertas do Dependabot: ligados em 16/11/2026 (em 09/12/2026, 1 aberto: o `glob` de desenvolvimento); a evidência está na issue, e fechá-la é do responsável.

**Onde está a documentação**

- [docs/MVP.md](docs/MVP.md): estado de cada critério, com evidência e data.
- [docs/PLANO-DE-ACAO.md](docs/PLANO-DE-ACAO.md): plano do ciclo, pesquisa e backlog.

<h4 align="center"> 
	Valoriza 🚀
</h4>

<p align="center">
  <img alt="License" src="https://img.shields.io/static/v1?label=license&message=MIT&color=8257E5&labelColor=000000">

  <img src="https://img.shields.io/static/v1?label=NLW&message=Together&color=8257E5&labelColor=000000" alt="NLW Together" />
</p>

<p align="center">
  <img alt="Preview" src="./.github/preview.png">
</p>

## 🧠 O que aprendi

> Proposta de 01/11/2026, escrita a partir do código e das dependências. Ajuste com a sua experiência.

- Construir uma API em TypeScript com Express e TypeORM.
- Autenticar com JWT e guardar senhas com `bcryptjs`.
- Validar entradas com Zod e centralizar erros com `express-async-errors` (até o Express 4; desde o Express 5, #33, o próprio Express leva o erro async ao tratador).
- Separar o build (`tsc`) da execução em desenvolvimento (`ts-node-dev`).

### 💻 Sobre o desafio ✨

Valoriza é uma plataforma para promover o reconhecimento entre companheiros de equipe.

Esta API permite cadastrar colaboradores, autenticar com JWT, manter um catálogo de valores da empresa (tags, só para admins) e registrar elogios ligados a esses valores, com a consulta dos elogios enviados e recebidos.

### ▶️ Como executar

Pré-requisito: Node.js 22 ou superior.

```bash
npm install
cp .env.example .env          # preencha JWT_SECRET com 32+ caracteres aleatórios
npm run dev                   # http://localhost:3000 (migrations rodam sozinhas)
npm test                      # API, contrato OpenAPI e erros, com SQLite em memória
npm run build && npm start    # produção
npm run admin:promote -- pessoa@empresa.com   # torna um usuário admin
```

### 📡 Contrato da API

Erros sempre no formato `{ "error": "mensagem" }`. Rotas com 🔒 exigem `Authorization: Bearer <token>`.

Descrição completa em OpenAPI 3: [docs/openapi.yaml](./docs/openapi.yaml). Abra no [Swagger Editor](https://editor.swagger.io/) (File → Import file) para ver e testar as rotas. Um teste confere que toda rota de `src/routes.ts` está no arquivo.

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/health` | — | `200 {status}` |
| POST | `/users` | `name`, `email`, `password` (8–72) | `201 {id, name, email, admin}` — `409` se o e-mail existir, `429` com muitas contas da mesma rede |
| POST | `/login` | `email`, `password` | `200 {token, user}` — `401` se errar, `429` depois de 10 senhas erradas em 15 min |
| GET 🔒 | `/users` | — | `200 [{id, name}]` |
| POST 🔒 admin | `/tags` | `name` | `201 {id, name, name_custom}` — `403` sem admin, `409` duplicada |
| GET 🔒 | `/tags` | — | `200 [{id, name, name_custom}]` |
| POST 🔒 | `/compliments` | `tag_id`, `user_receiver`, `message` (1–500) | `201` elogio — `422` para si mesmo, `404` destinatário/tag, `429` se já enviou o mesmo hoje |
| GET 🔒 | `/users/compliments/send?page=1&limit=20` | — | `200 {items, page, limit, total}` elogios enviados, mais recentes primeiro (no mesmo segundo, pelo id) — `400` se `page` < 1 ou `limit` fora de 1–100 |
| GET 🔒 | `/users/compliments/receive?page=1&limit=20` | — | `200 {items, page, limit, total}` elogios recebidos, mais recentes primeiro (no mesmo segundo, pelo id) — `400` se `page` < 1 ou `limit` fora de 1–100 |
| GET 🔒 | `/users/compliments/summary` | — | `200 {total, tags: [{tag_id, tag, total}]}` — elogios recebidos por valor, do maior para o menor |

### ☁️ Hospedagem gratuita

- **Publicação:** Fora do ar desde a conferência de 31/10/2026; para ver o projeto, rode localmente (seção "Como executar").
- O serviço dorme após 15 min sem acesso e leva cerca de 1 min para acordar; o SQLite fica em disco temporário e volta vazio a cada reinício.
- O admin é criado na subida pelas variáveis `ADMIN_EMAIL` e `ADMIN_PASSWORD` (o plano free não tem Shell para `admin:promote`).
- Passo a passo completo: [docs/DEPLOY.md](./docs/DEPLOY.md).

### 📊 Estado do MVP & Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ANALISE.md](./docs/ANALISE.md) | Requisitos, diagnóstico (OWASP, LGPD, 3FN), rubrica e BDD |
| [docs/ARQUITETURA.md](./docs/ARQUITETURA.md) | C4, modelo de dados, contrato e ADRs |
| [docs/PLANO-DE-ACAO.md](./docs/PLANO-DE-ACAO.md) | Tarefas priorizadas por MoSCoW |
| [docs/DEPLOY.md](./docs/DEPLOY.md) | Plano de deploy gratuito no Render |

| Momento | Nota MVP | Situação |
|---|---|---|
| Antes (27/09/2026) | 3,52 | Reprovado — qualquer pessoa podia se cadastrar como admin, segredo do JWT no código e hash de senha nas respostas |
| Depois (27/09/2026) | 8,30 | Aprovado |

<p align="center">
  <img alt="Data Model" src="./.github/requisicoes.jpg" width="400px"> 
  <img alt="Data Model" src="./.github/modelo_dados.jpg" width="400px"> 
  <img alt="Data Model" src="./.github/beekeeper_visualizar_bd.jpg" width="400px"> 
</p>

#### 💻 Tecnologias

Esse projeto foi desenvolvido com as seguintes tecnologias:

- VSCode: editor de código
- [Node.js](https://nodejs.org/en/): 
- Npm, Yarn: Gerenciador de pacotes
- Insomnia: testar as requisições
- Beekeeper: Gerenciador de bd
- [Typescript](https://www.typescriptlang.org/)
- [Express](https://expressjs.com/pt-br/)
- [JSONWebToken](https://github.com/auth0/node-jsonwebtoken#readme)
- Extensão: jetbrains mono
- SQLite: banco de dados (via TypeORM)
- Linguagem SQL
- TypeORM

#### 💻 Detalhes do Liftoff

Instalar, Configurar e Testar o typescript no projeto
- [x] criar o projeto: `yarn init -y`: para criar o package.json
- [x] adicionar o typescript: `yarn add typescript -D`
- [x] executar no node: `node testtypescript.ts` (rascunho removido do repositório em 06/11/2026)
- [x] inicializar o typescript: `yarn tsc --init` 
- [x] converter o typescript: `yarn tsc` então cria o `testtypescript.js` 
- [x] executar no node: `node testtypescript.js`

Instalar, Configurar e Testar o express no projeto
- [x] adicionar o express: `yarn add express`
- [x] adicionar o biblioteca de tipagem: `yarn add @types/express -D`
- [x] converter o typescript: `yarn tsc` então cria o `server.js` 
- [x] executar no node: `node src/server.js`
- [x] `yarn add ts-node-dev -D`: para não ficar executando tsc todo vez.
- [x] src/server.ts
````typescript
import express from "express";
const app = express();//@types/express
app.listen(3000, () => console.log("Server is running"));//http://localhost:3000
````

Instalar, Configurar e Testar as routes no projeto
- [x] métodos disponíveis no protocolo http: get(buscar), post(inserir), put(editar), delete(remover), patch(alterar uma informação específica)
- [x] request(entrando), response(saíndo)
- [x] duas rotas testes em src/server.ts
````typescript 
app.get("/test", (req, res) => {
  return res.send("Olá NLW, método GET.")
})
app.post("/test-post", (req, res) => {
  return res.send("Olá NLW, método POST")
}) 
````
- [x] o método post não funciona diretamente pelo navegador, somente o get. Por isso, vamos ao insomnia para testar nossos métodos de requisição.

Construir e testar as requisições as rotas no insomnia
- [x] rota test com método GET
- [x] rota test-post com método POST 

#### 💻 Detalhes do Maximum Speed

- [x] Cadastro de usuários

Modelar, Criar e entender o banco de dados
- [x] O modelo de informações
- [x] Tipos de Parâmetros de requisições:
- Routes params: http://localhost:3000/produtos/78347583458345
- Query params: http://localhost:3000/produtos?name=teclado&descreption=tecladobom
- Body params: {"name": "teclado", "description":"tecladobom"}
- [x] Escolha do banco de dados para nossa necessidade de armazenamento de informações: 
- Opções de banco de dados: Postgree 
- Três formas de usar o banco de dados na aplicação: driver nativo do bd(Postgree), query builders(Knexjs), ORM(Sequelize, TypeORM, Prisma)
- Escolha para nossa aplicação é o TypeORM

Criar, configurar o banco de dados em ormconfig.json
- [x] TypeORM
- Instalação: `yarn add typeorm reflect-metadata sqlite3`
- Configuração através do arquivo json: `ormconfig.json`
- Inicialização do bd: `src/database/index.ts`
- Importação do bd no server: `import "./database";`
- [x] Migrations: controle de versionamento de tabelas
- configuração no ormconfig.json - cli: migrationsDir, entitiesDir
- `yarn typeorm -help`
- [x] Criar entidades Migrations (Usuário)
- `yarn typeorm migration:create -n CreateUsersTest`
- métodos up e down 
- configurando em createTable na CreateUsers conforme o modelo de negócios apresentado anteriormente.
- configurando em dropTable na CreateUsers
- rodar a migrations para inserir no banco de dados:`yarn typeorm migration:run`
- rodar a migrations para reverter no banco de dados:`yarn typeorm migration:revert`
- criar entidades no banco de dados: `yarn typeorm entity:create -n User`
- em tsconfig.json, configurar "experimentalDecorators": true, "emitDecoratorMetadata": true e "strictPropertyInitialization": false
- instalar biblioteca: `yarn add uuid` e suas tipagens: `yarn add @types/uuid -D`

Criar a camada Repositório que comunica nossa entidade com o BD
- Configurar os métodos CRUD para interagir com o bd: `Repositories/UsersRepositories.ts`
- Configurar os services - as regras de negócio

As regras de Negócio
Cadastro de Usuário
- [x] Não é permitido cadastrar mais de um usuário com o mesmo e-mail
- [x] Não é permitido cadastrar usuário sem e-mail
Cadastro de TAG
- [x] Não é permitido cadastrar mais de uma tag com o mesmo nome
- [x] Não é permitido cadastrar tag sem nome
- [x] Não é permitido o cadastro por usuários que não sejam administradores
Cadastro de elogios
- [x] Não é permitido um usuário cadastrar um elogio para si mesmo
- [x] Não é permitido cadastrar elogios para usuários inválidos
- [x] O usuário precisa estar autenticado na aplicação

#### 💻 Detalhes do In Orbit

Criar e configurar a camada Services
- CreateUserService.ts

Criar e configurar a camada Controllers
- CreateUserController.ts
- Insomnia: CreateUser, POST, JSON
- gerir as rotas: criar arquivo routes.ts
- testar no insomnia _.baseURL/users com CreateUser[POST/JSON]

Tratamento de excessão
- não usar try/catch (throw) diretamente no código
- tratar no server.ts

- [x] Cadastro de tags (elogios possíveis): somente usuário administrador
Criar a migration de TAG
- criado a migration: `yarn typeorm migration:create -n CreateTags`
- criado a estrutura de tags no bd:`yarn typeorm migration:run`

Criar o repositório de TAG
- configurar TagsRepositories.ts

Criar o services de TAG
- configurar CreateTagService.ts
- atenção a regra de negócio para a tag

Criar o controller de TAG
- CreateTagController.ts
- importar na routes
- testar no insomnia _.baseURL/tags com CreateTag[POST/JSON]

Não é permitido o cadastro por usuários que não sejam administradores
- criar um middleware para verificar se o usuário é o administrador: ensureAdmin.ts
- ainda sem o token jwt, podemos colocar true ou false para o admin para testar permissão

#### 💻 Detalhes do Landing

Autenticação de usuário: gerar token jwt, validar usuário logado nas rotas necessárias
- `yarn add jsonwebtoken`
- `yarn add @types/jsonwebtoken -D`
- criar estrutura para gerar o token com o jwt
- criar uma migration para adicionar uma coluna de senha na nossa tabela no bd: `yarn typeorm migration:create -n AlterUserAddPassword`
- rodar nossa migration: `yarn typeorm migration:run`
- mudar nossa entidade
- mudar nosso repositório
- mudar nosso service
- mudar nosso controller
- criptografar nossa senha antes de enviar para o repositório: `yarn add bcryptjs` e `yarn add @types/bcryptjs -D`
- em services/createUserService.ts aplico a conversão na password:`const passwordHash = await hash(password, 8);` 
- criar a services/AuthenticateUserService.ts responsável por autenticar nosso usuário
- Verificar se email existe
- verificar se senha está correta
- 123456 / 783645734-sdhfhsdf7762374234234
- Gerar token: services/AuthenticateUserService
- gerar o parâmetro chave secreta: md5 generator: md5 hash
- rota /login

Criar a Estrutura de Compliments
- criar migration createCompliments.ts
- criar entities/compliments.ts
- criar repositories/ComplimentsRepositories.ts
- criar services/createComplimentsService.ts
- criar controller/createComplimentsController.ts

#### 💻 Detalhes do Surface Exploration

- middlewares/ensureAdmin.ts
- validar autenticação: receber o token, validar se o token está preenchido, validar se o token é válido, recuperar informações do usuário
- corrigir compliments
- insomnia: requisição createTag: Mudado para Bearer Token para passar o nosso token de autenticação.

- [x] Cadastro de elogios: id do usuário, id da tag, data da criação
- [x] Listagem de Usuários, Listagem de tags, Listagem de elogios por usuários
- [x] cadastrar tags com nossos administradores
- [x] conseguir autenticar nosso usuário com jwt
- [x] fazer cadastro de usuário 
- [x] fazer cadastro de elogios
- [x] listagem dos elogios do usuário logado: ListUserReceiveComplimentsService e ListUserSendComplimentsService
- [x] List User Compliment: Service, Controller, Routas de GET para send e para receive
- [x] listagem das tags do usuário logado: ListTagsService
- [x] List User Tags: Service, Controller, Routas de GET tags
- atenção mesmas rotas com métodos diferentes pode.
- biblioteca para customizar dados, transformar uma classe: class-transformer: `yarn add class-transformer`
- configurar em tag.ts com expose para name_custom
- listagem dos usuários: ListUserService
- adicionado e configurado o cors: `yarn add cors` e `yarn add @types/cors` 

### 🚀 Avançar com Novas Funcionalidades 

- [ ] notificação via email com serviço de recebimento
- [ ] colocar em produção em hospedagem gratuita (Render): publicação parada desde 31/10/2026, decisão em [#16](https://github.com/douglasabnovato/valoriza/issues/16); plano em docs/DEPLOY.md
- [ ] criar um frontend

#### 🔖 Detalhes no Notion

Podemos ver mais detalhes do projeto através [desse link](https://www.notion.so/Mission-Node-js-a25b063cc195465180563951d03e2459) no Notion.  

#### 🚀 Como executar

Veja a seção [Como executar](#️-como-executar) no início deste README. As migrations rodam automaticamente ao subir a API.
 
#### 🚀 Outras produções

- [valoriza i](https://github.com/AlvesWesley/nlw-valoriza)
- [valoriza ii](https://github.com/massenandev/nlw-valoriza)

#### 📄 Licença

Esse projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE.md) para mais detalhes.

---  

Feito com ❤️ por Douglas A B Novato 👋🏽 [Entre em contato!](https://www.linkedin.com/in/douglasabnovato/).<br/>
Fonte do projeto: [Rocketseat - Next Level Week Together - Edição 6 na trilha Mission: Node.js](https://www.rocketseat.com.br/)
