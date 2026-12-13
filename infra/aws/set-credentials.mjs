#!/usr/bin/env node
//
// Sets the user name and password for a deployed copy of the Twine web app.
// Run it yourself, in a terminal; it asks for the password without showing it:
//
//   node infra/aws/set-credentials.mjs
//
// Running it again changes the password and signs every browser out.
//
// Nothing secret is stored in this repository. What goes to AWS is the user
// name, a salted hash, and a freshly generated secret that sessions are signed
// with -- never the password itself.

import {execFileSync} from 'node:child_process';
import {createHash, pbkdf2Sync, randomBytes} from 'node:crypto';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// These must match login.html.

export const KEY_ITERATIONS = 600000;
export const KEY_SALT_PREFIX = 'twine-web:';

/**
 * Derives the key that the login page sends in place of the password.
 */
export function deriveKey(user, password) {
	return pbkdf2Sync(
		password,
		KEY_SALT_PREFIX + user,
		KEY_ITERATIONS,
		32,
		'sha256'
	).toString('hex');
}

/**
 * Returns what the sign-in function needs to recognise a user: see
 * auth-function.js.
 */
export function createConfig(user, password) {
	const salt = randomBytes(16).toString('hex');

	return {
		user: encodeURIComponent(user),
		salt,
		hash: createHash('sha256')
			.update(salt + ':' + deriveKey(user, password))
			.digest('hex'),
		secret: randomBytes(32).toString('base64url')
	};
}

function ask(question, {hidden = false} = {}) {
	return new Promise((resolve, reject) => {
		const {stdin, stdout} = process;

		if (!stdin.isTTY) {
			reject(new Error('This needs to be run in a terminal.'));
			return;
		}

		let answer = '';

		stdout.write(question);
		stdin.setRawMode(true);
		stdin.resume();
		stdin.setEncoding('utf8');

		function finish(error) {
			stdin.setRawMode(false);
			stdin.pause();
			stdin.off('data', onData);
			stdout.write('\n');

			if (error) {
				reject(error);
			} else {
				resolve(answer);
			}
		}

		function onData(chunk) {
			for (const char of chunk) {
				if (char === '\r' || char === '\n') {
					finish();
					return;
				}

				if (char === '\u0003') {
					finish(new Error('Cancelled.'));
					return;
				}

				if (char === '\u007f' || char === '\b') {
					if (answer.length > 0) {
						answer = answer.slice(0, -1);

						if (!hidden) {
							stdout.write('\b \b');
						}
					}
				} else if (char >= ' ') {
					answer += char;

					if (!hidden) {
						stdout.write(char);
					}
				}
			}
		}

		stdin.on('data', onData);
	});
}

function aws(...args) {
	return execFileSync('aws', args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit']
	}).trim();
}

async function main() {
	const stack = process.env.TWINE_STACK_NAME ?? 'twine-web';
	const storeArn = aws(
		'cloudformation', 'describe-stacks',
		'--region', 'us-east-1',
		'--stack-name', stack,
		'--query', "Stacks[0].Outputs[?OutputKey=='CredentialsStoreArn'].OutputValue | [0]",
		'--output', 'text'
	);

	if (!storeArn || storeArn === 'None') {
		throw new Error(`Couldn't find the credentials store of stack '${stack}'.`);
	}

	const user = (await ask('User name: ')).trim();

	if (user === '') {
		throw new Error('The user name is empty.');
	}

	const password = await ask('Password (not shown): ', {hidden: true});

	if (password.length < 12) {
		throw new Error('Use a password of at least 12 characters.');
	}

	if ((await ask('Password again: ', {hidden: true})) !== password) {
		throw new Error("The passwords don't match.");
	}

	// The value goes through a private temporary file instead of the command
	// line, where other programs on this computer could see it.

	const directory = mkdtempSync(join(tmpdir(), 'twine-credentials-'));
	const file = join(directory, 'config.json');

	try {
		writeFileSync(file, JSON.stringify(createConfig(user, password)), {
			mode: 0o600
		});

		const etag = aws(
			'cloudfront-keyvaluestore', 'describe-key-value-store',
			'--kvs-arn', storeArn,
			'--query', 'ETag',
			'--output', 'text'
		);

		aws(
			'cloudfront-keyvaluestore', 'put-key',
			'--kvs-arn', storeArn,
			'--if-match', etag,
			'--key', 'config',
			'--value', pathToFileURL(file).href,
			'--output', 'text'
		);
	} finally {
		rmSync(directory, {force: true, recursive: true});
	}

	console.log(
		`Credentials set for '${user}'. They can take a minute to reach every CloudFront location.`
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main().catch(error => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
