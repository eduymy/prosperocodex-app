"use server";

import { refresh } from "next/cache";
import { rowAnswer, type RowAnswer } from "@/lib/admin/row-result";
import { deleteFirmwareEntry, restoreDetected, restoreFirmwareSignal, reverifyFirmwareEntry } from "./firmware";
import { approveCandidate, ignoreSensitiveCandidate, unapproveCandidate, untrackRepo, updateRepoCategory } from "./repos";
import { cancelChannelRequest, deleteAlertType, removeCatalog, removeChannel, setAlertHidden, toggleChannel } from "./settings";

const ACTIONS = {
  reverifyFirmwareEntry,
  deleteFirmwareEntry,
  restoreFirmwareSignal,
  restoreDetected,
  setAlertHidden,
  deleteAlertType,
  toggleChannel,
  removeChannel,
  cancelChannelRequest,
  removeCatalog,
  updateRepoCategory,
  untrackRepo,
  unapproveCandidate,
  approveCandidate,
  ignoreSensitiveCandidate,
};

export type RowActionName = keyof typeof ACTIONS;

/**
 * SPEC031 / RF2 — A row action of the panel without leaving the page: the same action, with its checks and
 * cache tags, whose redirect is turned into an answer. The page comes drawn again with it.
 */
export async function runRowAction(name: RowActionName, form: FormData): Promise<RowAnswer> {
  if (!Object.hasOwn(ACTIONS, name)) return { error: "Acción no válida." };
  // Before the action: the `updateTag` of those that have one asks for more than this.
  refresh();
  try {
    await ACTIONS[name](form);
  } catch (thrown) {
    const answer = rowAnswer(thrown);
    if (answer) return answer;
    throw thrown;
  }
  return { error: "No se sabe si se ha guardado. Recarga la página para comprobarlo." };
}
