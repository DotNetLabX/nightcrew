'use strict';
/** The command diagnostics that identify a connection refusal from the container engine. */

const ENGINE_REFUSAL = 'container-engine-unreachable';
const CONNECTION_ERRORS = [
  /\bDocker is either not running or misconfigured\b/i,
  /(?:^|\s|--->\s*)(?:[\w]+\.)*DockerUnavailableException[ \t]*:/m,
  /\bCould not find a valid Docker environment\b/i,
  /\bCannot connect to the Docker daemon\b/i,
];
const ENDPOINT = String.raw`(?:npipe:\/\/\.\/pipe\/docker_engine|(?:unix:\/\/)?\/var\/run\/docker\.sock)(?![\w./-])`;
const ENDPOINT_ERRORS = [
  new RegExp(String.raw`\b(?:failed to connect|cannot connect) to (?:(?:the )?Docker endpoint at )?['"]?${ENDPOINT}`, 'i'),
  new RegExp(String.raw`\b(?:dial unix|open|connect(?: to)?) ['"]?${ENDPOINT}['"]?: (?:connect: )?(?:connection refused|access is denied|permission denied|no such file or directory|the system cannot find the file specified|unreachable)\b`, 'i'),
];

function isEngineRefusal({ code, status, tree, stdout, stderr }) {
  const failed = code ? tree === true && (code === 'ETIMEDOUT' || code === 'ENOBUFS') : Number.isInteger(status) && status !== 0;
  if (!failed || tree === false) return false;
  return [stdout, stderr].some((output) => output && (
    CONNECTION_ERRORS.some((pattern) => pattern.test(output)) ||
    ENDPOINT_ERRORS.some((pattern) => pattern.test(output))
  ));
}

module.exports = { ENGINE_REFUSAL, isEngineRefusal };
