import { changePrefix, combatAttributes } from "./config.mjs";

export const contextNoteTargets = {
  [`${changePrefix}.max_squadrons`]: {
    category: `${changePrefix}.module`,
    label: "PF1FS.MaxSquadrons",
  },
  [`${changePrefix}.initiative`]: {
    category: `${changePrefix}.module`,
    label: "PF1.Initiative",
  },
  ...Object.entries(combatAttributes).reduce((acc, [key, label]) => {
    acc[`${changePrefix}.${key}`] = { category: `${changePrefix}.module`, label };
    return acc;
  }, {}),
};

export const contextNoteCategories = {
  [`${changePrefix}.module`]: {
    label: "PF1FS.FleetManagement",
  },
};
