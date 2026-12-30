import assert from 'node:assert/strict'
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { prepareLinuxCli } from './linux-cli-release.mjs'

const cli = new URL(
  '../src-tauri/packages/linux/clash-verge-cli',
  import.meta.url,
)
const linuxBundleConfig = new URL(
  '../src-tauri/tauri.linux.conf.json',
  import.meta.url,
)
const linuxPostInstall = new URL(
  '../src-tauri/packages/linux/post-install.sh',
  import.meta.url,
)

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'clash-verge-cli-'))
  t.after(() => rm(directory, { force: true, recursive: true }))
  const dataDirectory = join(directory, 'data')
  const config = join(dataDirectory, 'config.yaml')
  const core = join(directory, 'fake-mihomo')
  const argumentsFile = join(directory, 'arguments.txt')

  await mkdir(dataDirectory)
  await writeFile(config, 'mixed-port: 7890\n', 'utf8')
  await writeFile(
    core,
    `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "$FAKE_MIHOMO_ARGUMENTS"\nexit "\${FAKE_MIHOMO_EXIT_CODE:-0}"\n`,
    'utf8',
  )
  await chmod(core, 0o755)

  return { argumentsFile, config, core, dataDirectory }
}

function invoke(args, environment = {}) {
  return spawnSync('bash', [cli.pathname, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...environment },
  })
}

test('run starts Mihomo with the selected config and data directory', async (t) => {
  const { argumentsFile, config, core, dataDirectory } = await fixture(t)
  const result = invoke(
    [
      'run',
      '--config',
      config,
      '--data-dir',
      dataDirectory,
      '--core',
      core,
      '--',
      '-ext-ctl',
      '127.0.0.1:9090',
    ],
    { FAKE_MIHOMO_ARGUMENTS: argumentsFile },
  )

  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    (await readFile(argumentsFile, 'utf8')).trim().split('\n'),
    [
      '-d',
      dataDirectory,
      '-f',
      config,
      '-ext-ctl',
      '127.0.0.1:9090',
    ],
  )
})

test('check adds Mihomo configuration validation mode', async (t) => {
  const { argumentsFile, config, core, dataDirectory } = await fixture(t)
  const result = invoke(['check', '-f', config, '-c', core], {
    FAKE_MIHOMO_ARGUMENTS: argumentsFile,
  })

  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    (await readFile(argumentsFile, 'utf8')).trim().split('\n'),
    ['-t', '-d', dataDirectory, '-f', config],
  )
})

test('environment variables provide headless deployment defaults', async (t) => {
  const { argumentsFile, config, core, dataDirectory } = await fixture(t)
  const result = invoke(['run'], {
    CLASH_VERGE_CONFIG: config,
    CLASH_VERGE_DATA_DIR: dataDirectory,
    CLASH_VERGE_MIHOMO: core,
    FAKE_MIHOMO_ARGUMENTS: argumentsFile,
  })

  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    (await readFile(argumentsFile, 'utf8')).trim().split('\n'),
    ['-d', dataDirectory, '-f', config],
  )
})

test('version delegates to the selected Mihomo core', async (t) => {
  const { argumentsFile, core } = await fixture(t)
  const result = invoke(['version', '--core', core], {
    FAKE_MIHOMO_ARGUMENTS: argumentsFile,
  })

  assert.equal(result.status, 0, result.stderr)
  assert.equal(await readFile(argumentsFile, 'utf8'), '-v\n')
})

test('run returns the Mihomo exit status unchanged', async (t) => {
  const { argumentsFile, config, core } = await fixture(t)
  const result = invoke(['run', '--config', config, '--core', core], {
    FAKE_MIHOMO_ARGUMENTS: argumentsFile,
    FAKE_MIHOMO_EXIT_CODE: '17',
  })

  assert.equal(result.status, 17)
})

test('invalid input fails before attempting to start Mihomo', () => {
  const result = invoke([
    'run',
    '--config',
    '/path/that/does/not/exist.yaml',
    '--core',
    '/missing/mihomo',
  ])

  assert.equal(result.status, 2)
  assert.match(result.stderr, /configuration file is not readable/)
})

test('prebuild prepares an executable Tauri sidecar for the target host', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'clash-verge-cli-release-'))
  t.after(() => rm(directory, { force: true, recursive: true }))
  const sidecarDirectory = join(directory, 'sidecar')
  const target = await prepareLinuxCli({
    source: cli,
    sidecarDirectory,
    host: 'aarch64-unknown-linux-gnu',
  })

  assert.equal(
    target,
    join(
      sidecarDirectory,
      'clash-verge-cli-aarch64-unknown-linux-gnu',
    ),
  )
  assert.equal((await stat(target)).mode & 0o111, 0o111)
  assert.equal(await readFile(target, 'utf8'), await readFile(cli, 'utf8'))
})

test('Linux packages install the CLI and its Bash runtime', async () => {
  const config = JSON.parse(await readFile(linuxBundleConfig, 'utf8'))
  const externalBinaries = config.bundle.externalBin
  const postInstall = await readFile(linuxPostInstall, 'utf8')

  assert.ok(externalBinaries.includes('./sidecar/clash-verge-cli'))
  assert.ok(config.bundle.linux.deb.depends.includes('bash'))
  assert.ok(config.bundle.linux.rpm.depends.includes('bash'))
  assert.match(postInstall, /chmod \+x \/usr\/bin\/clash-verge-cli/)
})
