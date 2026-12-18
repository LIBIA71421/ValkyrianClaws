import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectName = 'valkyrian-claws';
const wranglerCli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));

function runWrangler(args, input) {
  const result = spawnSync(process.execPath, [wranglerCli, ...args], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    input,
    maxBuffer: 1024 * 1024,
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Wrangler terminó con código ${result.status ?? 'desconocido'}.`);
  return result.stdout;
}

function hasSecret(output, secretName) {
  return output.split(/\r?\n/).some((line) => {
    const cells = line.split(/[│|]/).map((cell) => cell.trim());
    const listedSecret = /^\s*-\s+([^:\s]+):/.exec(line)?.[1];
    return cells.includes(secretName) || line.trim() === secretName || listedSecret === secretName;
  });
}

const listArgs = ['pages', 'secret', 'list', `--project-name=${projectName}`];
const secrets = runWrangler(listArgs);

if (hasSecret(secrets, 'SESSION_SECRET')) {
  console.log('SESSION_SECRET ya existe en Production; se dejó sin cambios.');
} else {
  const secret = randomBytes(48).toString('base64url');
  runWrangler(
    ['pages', 'secret', 'put', 'SESSION_SECRET', `--project-name=${projectName}`],
    `${secret}\n`,
  );
  const verifiedSecrets = runWrangler(listArgs);
  if (!hasSecret(verifiedSecrets, 'SESSION_SECRET')) {
    throw new Error('Wrangler no confirmó SESSION_SECRET en Production.');
  }
  console.log('SESSION_SECRET se creó y verificó en Production. Su valor no se mostró.');
}
