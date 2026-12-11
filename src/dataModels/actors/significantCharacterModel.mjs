import { ActorProxyModel } from "./actorProxyModel.mjs";

export class SignificantCharacterModel extends ActorProxyModel {
  static defineSchema() {
    const parentFields = super.defineSchema();

    const fields = foundry.data.fields;

    return {
      ...parentFields,
      location: new fields.StringField(),
      boon: new fields.SchemaField({
        key: new fields.StringField({ choices: Object.keys(pf1fs.config.boons) }),
        squadronId: new fields.StringField(),
        active: new fields.BooleanField({ initial: false }),
      }),
    };
  }
}
