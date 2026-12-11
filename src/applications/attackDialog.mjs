export class AttackDialog {
  static async show(options = {}) {
    const { actor, rollMode = game.settings.get("core", "rollMode") } = options;

    let result;
    try {
      const template = `modules/${pf1fs.config.moduleId}/templates/apps/attack-dialog.hbs`;
      const templateData = {
        rollMode,
        rollModes: CONFIG.Dice.rollModes,
      };

      let title = game.i18n.localize("PF1.Attack");
      if (actor) {
        title += ` - ${actor.name}`;
      }

      result = await foundry.applications.api.DialogV2.prompt({
        window: { title },
        classes: ["pf1-v2", "pf1fs"],
        content: await renderTemplate(template, templateData),
        ok: {
          label: "PF1.Attack",
          callback: (event, button, dialog) => ({
            attackOverride: button.form.elements.attackOverride.value,
            attackBonus: button.form.elements.attackBonus.value,
            hitDamageOverride: button.form.elements.hitDamageOverride.value,
            hitDamageBonus: button.form.elements.hitDamageBonus.value,
            missDamageOverride: button.form.elements.missDamageOverride.value,
            missDamageBonus: button.form.elements.missDamageBonus.value,
            rollMode: button.form.elements.rollMode.value,
          }),
        },
      });
    } catch {
      return;
    }

    return result;
  }
}
