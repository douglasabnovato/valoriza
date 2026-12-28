/*
 * ListUsersService · colaboradores disponíveis para receber elogios (apenas id e nome).
 */
import { UsersRepositories } from "../repositories/UsersRepositories";
import { publicUser } from "../mappers/toPublic";

class ListUserService {
  /* Lista em ordem alfabética, sem e-mail nem senha (minimização de dados, LGPD). */
  async execute() {
    const users = await UsersRepositories().find();
    /* A ordem do SQLite põe minúsculas e acentos depois do Z */
    return users.sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id)).map(publicUser);
  }
}

export { ListUserService };
/* fim de ListUsersService */
