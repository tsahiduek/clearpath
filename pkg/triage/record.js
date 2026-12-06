import { ClearPathError } from "../../scripts/lib/schema.mjs";

export function assertRecord(config) {
  if (config?.record?.kind !== "git") {
    throw new ClearPathError("record.kind must be git.");
  }
  if (config?.record?.home !== "central") {
    throw new ClearPathError("record.home must be central.");
  }
}
