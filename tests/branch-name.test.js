import { describe, expect, it } from "vitest";
import { taskBranchName } from "../scripts/lib/branch.mjs";

const uuid = "550e8400-e29b-41d4-a716-446655440000";

describe("task branch names", () => {
  it("uses clearpath/<project>/<short-title>", () => {
    expect(
      taskBranchName({
        project: "acme",
        shortTitle: "add-cart-validation",
        uuid,
        existingBranches: [],
      }),
    ).toBe("clearpath/acme/add-cart-validation");
  });

  it("appends the first 8 characters of the uuid only when that branch already exists", () => {
    expect(
      taskBranchName({
        project: "acme",
        shortTitle: "add-cart-validation",
        uuid,
        existingBranches: ["clearpath/acme/add-cart-validation"],
      }),
    ).toBe("clearpath/acme/add-cart-validation-550e8400");
  });

  it("does not suffix a branch that is still free for another project", () => {
    expect(
      taskBranchName({
        project: "widgets",
        shortTitle: "fix-tax",
        uuid,
        existingBranches: ["clearpath/acme/fix-tax"],
      }),
    ).toBe("clearpath/widgets/fix-tax");
  });
});
