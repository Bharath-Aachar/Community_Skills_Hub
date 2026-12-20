import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CHARACTER_VARIANT,
  parseCharacterVariant,
  resolveCharacterOption,
} from "../src/lib/characters";

describe("Phase 1A — 3D Character Selection", () => {
  it("parses valid female and male variants explicitly", () => {
    assert.equal(parseCharacterVariant("female"), "female");
    assert.equal(parseCharacterVariant("male"), "male");
  });

  it("never infers character gender from names or arbitrary strings", () => {
    assert.equal(parseCharacterVariant("Aarav"), null);
    assert.equal(parseCharacterVariant("Priya"), null);
    assert.equal(parseCharacterVariant("John Doe"), null);
    assert.equal(parseCharacterVariant(""), null);
    assert.equal(parseCharacterVariant(null), null);
    assert.equal(parseCharacterVariant(undefined), null);
  });

  it("resolves fallback character cleanly with valid static assets", () => {
    const fallback = resolveCharacterOption("unknown-name");
    assert.equal(fallback.variant, DEFAULT_CHARACTER_VARIANT);
    assert.ok(fallback.imageSrc.startsWith("/characters/student-"));

    const male = resolveCharacterOption("male");
    assert.equal(male.variant, "male");
    assert.equal(male.imageSrc, "/characters/student-male.jpg");

    const female = resolveCharacterOption("female");
    assert.equal(female.variant, "female");
    assert.equal(female.imageSrc, "/characters/student-female.jpg");
  });

  it("provides a deterministic fallback when existing users have no saved preference", () => {
    const missingPref = resolveCharacterOption(null);
    assert.equal(missingPref.variant, DEFAULT_CHARACTER_VARIANT);

    const emptyPref = resolveCharacterOption("");
    assert.equal(emptyPref.variant, DEFAULT_CHARACTER_VARIANT);
  });
});
