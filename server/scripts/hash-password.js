import bcrypt from 'bcryptjs';

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Run this command in an interactive terminal.'));
      return;
    }

    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    let value = '';

    const finish = (error) => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (character) => {
      if (character === '\u0003') return finish(new Error('Password setup cancelled.'));
      if (character === '\r' || character === '\n') return finish();
      if (character === '\u007f' || character === '\b') {
        value = value.slice(0, -1);
        return;
      }
      value += character;
    };
    input.on('data', onData);
  });
}

const password = await readHidden('New researcher password: ');
if (password.length < 12) {
  throw new Error('Choose a password with at least 12 characters.');
}
const confirmation = await readHidden('Confirm password: ');
if (password !== confirmation) {
  throw new Error('Passwords do not match.');
}
console.info(`RESEARCHER_PASSWORD_HASH=${await bcrypt.hash(password, 12)}`);
