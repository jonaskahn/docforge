#!/usr/bin/env node
"use strict";
/** Launcher: delegates to runtime/diagrams/render_diagram.js. */

module.exports = require("../../diagrams/js/render_diagram.js");

if (require.main === module) {
  process.exitCode = module.exports.main();
}
