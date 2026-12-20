#!/usr/bin/env node
'use strict';
const { critiqueVerdict } = require('./lib/critique-verdict');
const { runHook } = require('./lib/stop-input');

if (require.main === module) runHook(critiqueVerdict);
