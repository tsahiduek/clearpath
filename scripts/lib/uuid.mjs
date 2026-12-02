import { randomUUID } from "node:crypto";

export function createUuid() {
  return randomUUID();
}
