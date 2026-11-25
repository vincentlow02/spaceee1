// Read the password from stdin; never pass it as a command-line argument.
import {randomBytes,scryptSync} from 'node:crypto';
let input='';
for await (const chunk of process.stdin) input+=chunk;
const password=input.replace(/\r?\n$/,'');
if (password.length<12 || Buffer.byteLength(password,'utf8')>256) {
  console.error('Choose a password of at least 12 characters and at most 256 UTF-8 bytes.');
  process.exitCode=1;
} else {
  const salt=randomBytes(16);
  const hash=scryptSync(password,salt,32,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  process.stdout.write(`scrypt$${salt.toString('hex')}$${hash.toString('hex')}\n`);
}
