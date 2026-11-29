import { describe, expect, it } from "vitest";
import { taskBranchName } from "../scripts/lib/branch.mjs";

const uuid = "550e8400-e29b-41d4-a716-446655440000";

describe("task branch names", () => {
  it("uses clearpath/<project>/<short-title>", () => {
    expect(
      taskBranchName({
        project: "medusa",
        shortTitle: "add-cart-validation",
        uuid,
        existingBranches: [],
      }),
    ).toBe("clearpath/medusa/add-cart-validation");
  });

  it("appends the first 8 characters of the uuid only when that branch already exists", () => {
    expect(
      taskBranchName({
        project: "medusa",
        shortTitle: "add-cart-validation",
        uuid,
        existingBranches: ["clearpath/medusa/add-cart-validation"],
      }),
    ).toBe("clearpath/medusa/add-cart-validation-550e8400");
  });

  it("does not suffix a branch that is still free, including for a non-medusa project", () => {
    expect(
      taskBranchName({
        project: "widgets",
        shortTitle: "fix-tax",
        uuid,
        existingBranches: ["clearpath/medusa/fix-tax"],
      }),
    ).toBe("clearpath/widgets/fix-tax");
  });
});
