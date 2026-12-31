import { describe, expect, test } from "bun:test";

import { isGuestWorkspacePath } from "../src/lib/guest-workspace";

describe("guest workspace route access", () => {
    test("allows public creation and supplier browsing, but not supplier details", () => {
        expect(isGuestWorkspacePath("/suppliers")).toBe(true);
        expect(isGuestWorkspacePath("/suppliers/categories/food-drink")).toBe(true);
        expect(isGuestWorkspacePath("/suppliers/123")).toBe(false);
        expect(isGuestWorkspacePath("/")).toBe(true);
        expect(isGuestWorkspacePath("/create")).toBe(true);
        expect(isGuestWorkspacePath("/assets")).toBe(false);
        expect(isGuestWorkspacePath("/admin")).toBe(false);
        expect(isGuestWorkspacePath("/create/anything")).toBe(false);
    });
});
