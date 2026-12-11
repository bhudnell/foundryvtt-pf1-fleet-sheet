import { AttackDialog } from "../../applications/attackDialog.mjs";
import { syncManager } from "../../util/syncManager.mjs";
import { DefaultChange } from "../../util/utils.mjs";

import { BaseActor } from "./baseActor.mjs";

export class SquadronActor extends BaseActor {
  async rollMoraleCheck(options = {}) {
    const parts = this._getRollParts(`${pf1fs.config.changePrefix}.morale`);

    // Add context notes
    const rollData = this.getRollData();

    const notes = await this.getContextNotesParsed(`${pf1fs.config.changePrefix}.morale`, { rollData });

    const props = [];
    if (notes.length > 0) {
      props.push({ header: game.i18n.localize("PF1.Notes"), value: notes });
    }

    const rollOptions = {
      ...options,
      parts,
      rollData,
      flavor: pf1fs.config.combatAttributes.morale,
      chatTemplateData: { properties: props },
      speaker: ChatMessage.implementation.getSpeaker({ actor: this, token: this.token }),
    };

    return pf1.dice.d20Roll(rollOptions);
  }

  async rollAttack({ skipDialog = false } = {}) {
    // show attack dialog
    let overrides = {};
    if (!skipDialog) {
      overrides = await AttackDialog.show({ actor: this });
      if (overrides == null) {
        return;
      }
    }

    // get targets
    let targets;
    if (!game.settings.get("pf1", "disableAttackCardTargets")) {
      targets = Array.from(game.user.targets)
        .filter((t) => t.actor.type === pf1fs.config.squadronId)
        .map((t) => ({
          img: t.document.texture.src,
          actor: t.actor,
          uuid: t.document.uuid,
        }));
    }

    // get roll data
    const rollData = this.getRollData();

    // generate attack roll
    const attackParts = this._getRollParts(`${pf1fs.config.changePrefix}.av`, overrides.attackBonus);
    const attackFormula = [overrides.attackOverride || pf1.dice.D20RollPF.standardRoll, ...attackParts].join("+");
    const attackRoll = new pf1.dice.D20RollPF(attackFormula, rollData);

    await this._evaluateRoll(attackRoll, "Attack");

    // generate hit damage roll
    const hitDamageParts = this._getRollParts(`${pf1fs.config.changePrefix}.damageBonus`, overrides.hitDamageBonus);
    const hitFormula = [overrides.hitDamageOverride || "1d6", ...hitDamageParts].join("+");
    const hitDamageRoll = new pf1.dice.D20RollPF(hitFormula, rollData, {
      flavor: game.i18n.localize("PF1FS.HitDamage"),
    });

    await this._evaluateRoll(hitDamageRoll, "Hit Damage");

    // generate miss damage roll
    const missFormula = [
      overrides.missDamageOverride || `1d4-1[${game.i18n.localize("PF1.Base")}]`,
      ...(overrides.missDamageBonus ? [overrides.missDamageBonus] : []),
    ].join("+");
    const missDamageRoll = new pf1.dice.D20RollPF(missFormula, rollData, {
      flavor: game.i18n.localize("PF1FS.MissDamage"),
    });

    await this._evaluateRoll(missDamageRoll, "Miss Damage");

    // Add context notes
    const attackNotes = await this.getContextNotesParsed(`${pf1fs.config.changePrefix}.av`, { rollData });
    const damageNotes = await this.getContextNotesParsed(`${pf1fs.config.changePrefix}.damageBonus`, { rollData });
    const moraleNotes = [];

    if (attackRoll.isNat20) {
      damageNotes.push({ text: game.i18n.localize("PF1FS.Nat20Damage") });
      moraleNotes.push({ text: game.i18n.localize("PF1FS.Nat1Morale") });
    } else if (attackRoll.isNat1) {
      damageNotes.push({ text: game.i18n.localize("PF1FS.Nat1Damage") });
      moraleNotes.push({ text: game.i18n.localize("PF1FS.Nat1Morale") });
    }

    const noteGroups = [
      ["PF1.Attack", attackNotes],
      ["PF1.Damage", damageNotes],
      ["PF1FS.MoraleScore", moraleNotes],
    ];

    const properties = noteGroups
      .filter(([, notes]) => notes.length)
      .map(([header, value]) => ({
        header: game.i18n.localize(header),
        value,
      }));

    // create template data
    const template = `modules/${pf1fs.config.moduleId}/templates/chat/attack-roll.hbs`;
    const templateData = {
      actorId: this.id,
      tokenUuid: this.token?.uuid,
      targets,
      atk: {
        attack: {
          flavor: game.i18n.localize("PF1.Attack"),
          inlineRoll: this._createInlineRoll(attackRoll, true),
        },
        damage: {
          hit: hitDamageRoll,
          miss: missDamageRoll,
        },
        damageRows: [
          {
            hit: {
              inlineRoll: this._createInlineRoll(hitDamageRoll),
            },
            miss: {
              inlineRoll: this._createInlineRoll(missDamageRoll),
            },
          },
        ],
        overrides: {
          attack: !!overrides.attackOverride,
          hitDamage: !!overrides.hitDamageOverride,
          missDamage: !!overrides.missDamageOverride,
        },
      },
      properties,
    };

    const chatData = {
      type: "action",
      speaker: ChatMessage.implementation.getSpeaker({ actor: this, token: this.token }),
      style: CONST.CHAT_MESSAGE_STYLES.OTHER,
      sound: CONFIG.sounds.dice,
      rollMode: overrides.rollMode || game.settings.get("core", "rollMode"),
      flags: { [pf1fs.config.moduleId]: { attackCard: true } },
    };

    // post message
    const enrichOptions = {
      rollData,
      secrets: this.isOwner,
      relativeTo: this,
    };

    const content = await renderTemplate(template, templateData);
    chatData.content = await TextEditor.enrichHTML(content, enrichOptions);
    ChatMessage.implementation.applyRollMode(chatData, chatData.rollMode);

    const result = await ChatMessage.implementation.create(chatData);

    // Deselect targets
    if (game.settings.get("pf1", "clearTargetsAfterAttack") && game.user.targets.size) {
      game.user._onUpdateTokenTargets([]);

      // Above does not communicate targets to other users, so..
      game.user.broadcastActivity({ targets: [] });
    }

    return result;
  }

  _getRollParts(target, bonus) {
    const changes = pf1.documents.actor.changes.getHighestChanges(
      this.changes.filter((c) => c.value && c.operator !== "set" && c.target === target),
      { ignoreTarget: true }
    );

    return [...(bonus ? [bonus] : []), ...changes.map((c) => `${c.value}[${c.flavor}]`)];
  }

  async _evaluateRoll(roll, type) {
    try {
      await roll.evaluate();
    } catch (err) {
      throw new Error(`${type} roll evaluation failed:\n${roll.formula}\n`, { cause: err });
    }

    return roll;
  }

  _createInlineRoll(roll, d20 = false) {
    const classes = ["inline-dsn-hidden"];
    if (d20) {
      if (roll.isNat20) {
        classes.push("natural-20", "success");
      }
      if (roll.isNat1) {
        classes.push("natural-1", "failure");
      }
    }
    return roll.toAnchor({ classes });
  }

  _prepareTypeChanges(changes) {
    const system = this.system;

    const sigCharBonus = system.commodore.isSignificant ? 2 : 0;
    const mercPenalty = system.isMercenary ? 2 : 0;
    const shipCount = system.ships.filter((s) => !s.disabled).length;

    // dv
    changes.push(new DefaultChange(system.commodore.profSailor, `${pf1fs.config.changePrefix}.dv`, "PF1FS.Commodore"));

    // av
    changes.push(
      new DefaultChange(system.commodore.profSailor, `${pf1fs.config.changePrefix}.av`, "PF1FS.Commodore"),
      new DefaultChange(sigCharBonus, `${pf1fs.config.changePrefix}.av`, "PF1FS.SigCharacter")
    );

    // damage bonus
    changes.push(
      new DefaultChange(shipCount, `${pf1fs.config.changePrefix}.damageBonus`, "PF1FS.TotalShips"),
      new DefaultChange(sigCharBonus, `${pf1fs.config.changePrefix}.damageBonus`, "PF1FS.SigCharacter")
    );

    // morale
    changes.push(
      new DefaultChange(system.commodore.chaMod, `${pf1fs.config.changePrefix}.morale`, "PF1FS.Commodore"),
      new DefaultChange(sigCharBonus, `${pf1fs.config.changePrefix}.morale`, "PF1FS.SigCharacter"),
      new DefaultChange(-system.lossCount, `${pf1fs.config.changePrefix}.morale`, "PF1FS.LossCount"),
      new DefaultChange(-mercPenalty, `${pf1fs.config.changePrefix}.morale`, "PF1FS.MercenarySquadron")
    );

    // max ships
    changes.push(
      new DefaultChange(system.commodore.chaMod, `${pf1fs.config.changePrefix}.max_ships`, "PF1FS.Commodore")
    );

    // significant character boons
    const fleet = this.system.fleet?.actor;
    if (fleet) {
      for (const char of fleet.system.significantCharacters) {
        const boon = pf1fs.config.boons[char.boon.key];
        const squadId = char.boon.squadronId;

        if (!boon || !boon.forSquadron || (boon.selectSquad && squadId !== this.id) || !boon.mechanics.changes) {
          continue;
        }

        for (const change of boon.mechanics.changes) {
          changes.push(new pf1.components.ItemChange({ ...change, flavor: boon.label }));
        }
      }
    }

    // from commodore
    system.commodore.actor?.changes
      .filter((c) => c.target?.startsWith(pf1fs.config.changePrefix))
      .forEach((c) =>
        changes.push(new DefaultChange(c.value, c.target, `${game.i18n.localize("PF1FS.Commodore")} (${c.flavor})`))
      );

    // from admiral
    if (fleet) {
      fleet.system.admiral.actor?.changes
        .filter((c) => c.target?.startsWith(pf1fs.config.changePrefix))
        .forEach((c) =>
          changes.push(new DefaultChange(c.value, c.target, `${game.i18n.localize("PF1FS.Admiral")} (${c.flavor})`))
        );
    }
  }

  getSourceDetails(path) {
    const sources = super.getSourceDetails(path);

    const baseLabel = game.i18n.localize("PF1.Base");

    if (path === "system.combat.dv.total") {
      sources.unshift({
        name: baseLabel,
        value: 10,
      });
    } else if (path === "system.config.maxShips") {
      sources.unshift({
        name: baseLabel,
        value: 3,
      });
    }

    return sources;
  }

  _prepareConditionChanges(changes) {
    const fleet = this.system.fleet?.actor;
    if (!fleet) {
      return;
    }

    for (const [con, v] of Object.entries(fleet.system.conditions)) {
      const condition = pf1.registry.conditions.get(con);

      if (!v || !condition || !condition.flags?.[pf1fs.config.moduleId].forSquadron || !condition.mechanics.changes) {
        continue;
      }

      for (const change of condition.mechanics.changes) {
        changes.push(new pf1.components.ItemChange({ ...change, flavor: condition.name }));
      }
    }
  }

  prepareConditions() {}

  getShipCount() {
    const result = {
      current: this.system.config.currentShips,
      max: this.system.config.maxShips,
      issues: 0,
      // Count totals
      get discrepancy() {
        return this.max - this.current;
      },
      get missing() {
        return Math.max(0, this.discrepancy);
      },
      get excess() {
        return Math.max(0, -this.discrepancy);
      },
    };

    if (result.missing > 0 || result.excess) {
      result.issues += 1;
    }
    if (result.disabled > 0) {
      result.issues += 1;
    }

    return result;
  }

  get allNotes() {
    const allNotes = [];

    const fleet = this.system.fleet?.actor;
    if (!fleet) {
      return allNotes;
    }

    // add significant character notes
    for (const char of fleet.system.significantCharacters) {
      const boon = pf1fs.config.boons[char.boon.key];
      const squadId = char.boon.squadronId;

      if (!boon || !boon.forSquadron || (boon.selectSquad && squadId !== this.id) || !boon.mechanics.contextNotes) {
        continue;
      }

      const sigCharNotes = [];
      for (const note of boon.mechanics.contextNotes) {
        sigCharNotes.push(new pf1.components.ContextNote(note, { parent: this }));
      }
      allNotes.push({ notes: sigCharNotes, item: null });
    }

    // add commodore notes
    this.system.commodore.actor?.allNotes.forEach((n) =>
      allNotes.push({ ...n, notes: n.notes.filter((note) => note.target?.startsWith(pf1fs.config.changePrefix)) })
    );

    // add admiral notes
    if (fleet) {
      fleet.system.admiral.actor?.allNotes.forEach((n) =>
        allNotes.push({ ...n, notes: n.notes.filter((note) => note.target?.startsWith(pf1fs.config.changePrefix)) })
      );
    }

    // add condition notes
    for (const [con, v] of Object.entries(fleet.system.conditions)) {
      const condition = pf1.registry.conditions.get(con);

      if (
        !v ||
        !condition ||
        !condition.flags?.[pf1fs.config.moduleId].forSquadron ||
        !condition.mechanics.contextNotes
      ) {
        continue;
      }

      const conditionNotes = [];
      for (const note of condition.mechanics.contextNotes) {
        conditionNotes.push(new pf1.components.ContextNote(note, { parent: this }));
      }
      allNotes.push({ notes: conditionNotes, item: null });
    }

    return allNotes;
  }

  prepareData() {
    super.prepareData();

    if (!this.isToken && !syncManager.active) {
      syncManager.run(this, () => {
        this._syncFleet();
      });
    }
  }

  _syncFleet() {
    const fleet = this.system.fleet?.actor;
    if (fleet) {
      syncManager.prepare(fleet);
    }
  }
}
