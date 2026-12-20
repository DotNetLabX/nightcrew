#!/usr/bin/env node
'use strict';
const { critiqueVerdict } = require('./lib/critique-verdict');
const { textAskVerdict } = require('./lib/text-ask-verdict');
const { runHook } = require('./lib/stop-input');

runHook((event, root) => critiqueVerdict(event, root) ?? textAskVerdict(event, root));
