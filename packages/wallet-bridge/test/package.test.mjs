import assert from "node:assert/strict";
import { test } from "node:test";
import { VERSION } from "../dist/index.js";
test("version is set", () => assert.equal(VERSION, "0.1.0"));
