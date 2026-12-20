'use strict';

function createPluginNames(commandBase, installBase) {
  const commandPrefix = `${commandBase}:`;
  const belongs = (name, base) => typeof name === 'string' &&
    (name === base || (name.startsWith(base) && /^-[a-z0-9-]+$/.test(name.slice(base.length))));
  const rename = (name, from, to) => belongs(name, from) ? to + name.slice(from.length) : name;

  return {
    commandBase,
    commandPrefix,
    installBase,
    installName: (name) => rename(name, commandBase, installBase),
    commandName: (name) => rename(name, installBase, commandBase),
    isPluginAgent: (type) => typeof type === 'string' && type.includes(':') && belongs(type.split(':')[0], commandBase),
  };
}

module.exports = { createPluginNames, ...createPluginNames('nc:'.slice(0, -1), 'nightcrew') };
