'use strict';

const TEXT_TITLE_RE = /^(?:#{1,6}\s+)?(?:\*\*)?(?:`?●\s+|●\s+`)TOPIC\s+(\d+):`?\s+(.+?)(?:`)?(?:\*\*)?\s*$/;
const TEXT_QUESTION_RE = /^(\*\*)?`[^`]+\?`\1\s*\\?\s*$/;

module.exports = { TEXT_TITLE_RE, TEXT_QUESTION_RE };
