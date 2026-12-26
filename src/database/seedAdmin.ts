/*
 * seedAdmin.ts · garante um admin na subida quando ADMIN_EMAIL e ADMIN_PASSWORD existem no ambiente.
 * Motivo: no plano gratuito do Render não há Shell para rodar admin:promote e o disco é apagado a cada reinício.
 */
import { hash } from "bcryptjs";
import { UsersRepositories } from "../repositories/UsersRepositories";
import { config } from "../config";

/*
 * Cria o admin se o e-mail não existir. Se existir uma conta comum com ele, promove e troca a senha pela do ambiente:
 * o cadastro não confere o e-mail, então outra pessoa pode ter criado a conta antes. Sem variáveis, não faz nada.
 */
export async function seedAdmin(email = config.adminEmail, password = config.adminPassword): Promise<"criado" | "promovido" | "ignorado"> {
  if (!email || !password) return "ignorado";
  if (password.length < 8) throw new Error("ADMIN_PASSWORD precisa de no mínimo 8 caracteres.");
  const repository = UsersRepositories();
  const normalized = email.trim().toLowerCase();
  const existing = await repository.findOneBy({ email: normalized });
  if (existing) {
    if (!existing.admin) {
      await repository.update(existing.id, { admin: true, password: await hash(password, config.bcryptCost) });
    }
    return "promovido";
  }
  const user = repository.create({ name: "Admin", email: normalized, admin: true, password: await hash(password, config.bcryptCost) });
  await repository.save(user);
  return "criado";
}
/* fim de seedAdmin.ts */
