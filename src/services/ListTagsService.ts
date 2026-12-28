/*
 * ListTagsService · catálogo de tags em ordem alfabética.
 */
import { TagsRepositories } from "../repositories/TagsRepositories";
import { publicTag } from "../mappers/toPublic";

class ListTagsService {
  /* Lista as tags com o nome formatado (#nome). */
  async execute() {
    const tags = await TagsRepositories().find();
    /* A ordem do SQLite põe acentos depois do Z */
    return tags.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map(publicTag);
  }
}

export { ListTagsService };
/* fim de ListTagsService */
