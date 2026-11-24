import path = require("node:path");
import { createRequire } from "node:module";

// This helper is emitted at dist/tests/helpers/environment.cjs.
export const repositoryRoot = path.resolve(__dirname, "../../..");
export const testRoot = path.join(repositoryRoot, "tests");
// Source CJS fixtures resolve from tests/ regardless of the compiled suite depth.
export const fixtureRequire = createRequire(path.join(testRoot, "fixture.cjs"));
