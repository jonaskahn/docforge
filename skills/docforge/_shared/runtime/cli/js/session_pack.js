#!/usr/bin/env node
"use strict";
/** Launcher: delegates to runtime/session/session_pack.js. */

module.exports = require("../../session/js/session_pack.js");

if (require.main === module) {
  process.exitCode = module.exports.main();
}
