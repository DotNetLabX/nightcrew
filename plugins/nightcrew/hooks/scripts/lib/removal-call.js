'use strict';
/**
 * The line a landed merge prints, naming the call that deletes the branch's folder (remove-tree.js): `next` in
 * merge-close.js's result, and the merge stage's line in close-run.js's. Neither command deletes anything.
 */
const path = require('path');

const SCRIPT = path.join(__dirname, '..', 'remove-tree.js').replace(/\\/g, '/');

const removalCall = (branch) => `once nothing more will be committed on ${branch}, run from the main checkout, with the longest timeout: node "${SCRIPT}" --branch "${branch}" — and tell the owner the folder is gone, or why it stays`;

module.exports = { removalCall };
