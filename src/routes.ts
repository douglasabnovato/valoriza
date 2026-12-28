/*
 * routes.ts · rotas da API; tags, elogios e usuários exigem JWT; criar tag exige admin.
 */
import { Router } from "express";
import { CreateUserController } from "./controllers/CreateUserController";
import { CreateTagController } from "./controllers/CreateTagController";
import { limiteDeTentativas } from "./middlewares/limiteDeTentativas";
import { ensureAdmin } from "./middlewares/ensureAdmin";
import { AuthenticateUserController } from "./controllers/AuthenticateUserController";
import { CreateComplimentController } from "./controllers/CreateComplimentController";
import { ensureAuthenticated } from "./middlewares/ensureAuthenticated";
import { ListUserSendComplimentsController } from "./controllers/ListUserSendComplimentsController";
import { ListUserReceiveComplimentsController } from "./controllers/ListUserReceiveComplimentsController";
import { ListTagsController } from "./controllers/ListTagsController";
import { ListUsersController } from "./controllers/ListUsersController";
import { SummaryUserComplimentsController } from "./controllers/SummaryUserComplimentsController";
 
const router = Router();

const createUserController = new CreateUserController();
const createTagController = new CreateTagController();
const authenticateUserController = new AuthenticateUserController();
const createComplimentController = new CreateComplimentController();
const listUserSendComplimentsController =
  new ListUserSendComplimentsController();
const listUserReceiveComplimentsController =
  new ListUserReceiveComplimentsController();

const listTagsController = new ListTagsController();

const listUsersController = new ListUsersController();
const summaryUserComplimentsController = new SummaryUserComplimentsController();
 
router.post(
  "/tags",
  ensureAuthenticated,
  ensureAdmin,
  createTagController.handle
);

router.get("/tags", ensureAuthenticated, listTagsController.handle);

/* Contas criadas por endereço de rede; senhas erradas por endereço e, mais apertado, por endereço e e-mail */
const MINUTO = 60_000;
const errou = (status: number) => status === 401;
const limiteDeContas = limiteDeTentativas({ max: 60, janelaMs: 60 * MINUTO, chave: (r) => String(r.ip), conta: (s) => s === 201 });
const limitePorRede = limiteDeTentativas({ max: 50, janelaMs: 15 * MINUTO, chave: (r) => String(r.ip), conta: errou });
const limitePorConta = limiteDeTentativas({
  max: 10,
  janelaMs: 15 * MINUTO,
  chave: (r) => `${r.ip} ${String(r.body?.email ?? "").trim().toLowerCase().slice(0, 254)}`,
  conta: errou,
});

router.post("/users", limiteDeContas, createUserController.handle);
router.post("/login", limitePorRede, limitePorConta, authenticateUserController.handle);
router.post(
  "/compliments",
  ensureAuthenticated,
  createComplimentController.handle
);

router.get(
  "/users/compliments/send",
  ensureAuthenticated,
  listUserSendComplimentsController.handle
);
router.get(
  "/users/compliments/receive",
  ensureAuthenticated,
  listUserReceiveComplimentsController.handle
);

router.get(
  "/users/compliments/summary",
  ensureAuthenticated,
  summaryUserComplimentsController.handle
);

router.get("/users", ensureAuthenticated, listUsersController.handle);

export { router };
/* fim de routes.ts */
