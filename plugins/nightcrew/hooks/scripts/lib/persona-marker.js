'use strict';

const path = require('path');
const { personaWriteRole } = require('./persona-record');

function markerRole(root, event) {
  const file = event.tool_input?.file_path;
  if (typeof file !== 'string' || !file) return null;
  const marker = path.resolve(root, '.claude', '.current-agent');
  const target = path.resolve(event.cwd || root, file);
  return path.relative(marker, target) === '' ? personaWriteRole(event.tool_input) : null;
}

module.exports = { markerRole };
