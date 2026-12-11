import { ActorProxyModel } from "./actorProxyModel.mjs";

export class CommanderModel extends ActorProxyModel {
  static defineSchema() {
    const parentFields = super.defineSchema();

    const fields = foundry.data.fields;

    return {
      ...parentFields,
      isSignificant: new fields.BooleanField(),
    };
  }

  get chaMod() {
    if (!this.actor) {
      return 0;
    }

    return this.actor.system.abilities.cha.mod;
  }

  get profSailor() {
    if (!this.actor) {
      return 0;
    }

    const tag = game.settings.get(pf1fs.config.moduleId, pf1fs.config.profSailorTagSetting);

    return this.actor.system.skills.pro.subSkills?.[tag]?.mod ?? 0;
  }
}
