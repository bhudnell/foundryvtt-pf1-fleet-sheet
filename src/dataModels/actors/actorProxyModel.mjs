export class ActorProxyModel extends foundry.abstract.DataModel {
  static defineSchema() {
    const fields = foundry.data.fields;

    return {
      id: new fields.StringField({
        blank: false,
        initial: () => foundry.utils.randomID(),
        required: true,
        readonly: true,
      }),
      actor: new fields.ForeignDocumentField(pf1.documents.actor.ActorBasePF, { required: true }),
    };
  }

  get actorId() {
    return this.actor?._id;
  }

  get name() {
    return this.actor?.name;
  }
}
