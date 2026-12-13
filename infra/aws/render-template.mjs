// Prints template.yaml with the sign-in function's code filled in.
//
// CloudFormation wants a CloudFront Function's code inline in the template.
// Keeping it in its own file means it can be tested like any other code.

import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const read = name =>
	readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');
const placeholder = /^([ \t]*)__AUTH_FUNCTION_CODE__$/m;
const template = read('template.yaml');
const code = read('auth-function.js');
const match = placeholder.exec(template);

if (!match) {
	throw new Error("template.yaml has no __AUTH_FUNCTION_CODE__ placeholder");
}

// CloudFront Functions can be at most 10 KB.

if (Buffer.byteLength(code) > 10240) {
	throw new Error('auth-function.js is larger than 10 KB');
}

// Indent with spaces to sit inside the YAML block. Tabs inside the code are
// fine, as long as each line starts with the block's indentation.

const indented = code
	.trimEnd()
	.split('\n')
	.map(line => (line === '' ? '' : match[1] + line))
	.join('\n');

process.stdout.write(template.replace(placeholder, () => indented));
