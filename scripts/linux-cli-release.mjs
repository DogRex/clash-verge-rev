import { chmod, copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function prepareLinuxCli({
  source,
  sidecarDirectory,
  host,
}) {
  if (!host) throw new Error('Linux CLI target host is required')

  const target = join(sidecarDirectory, `clash-verge-cli-${host}`)
  await mkdir(sidecarDirectory, { recursive: true })
  await copyFile(source, target)
  await chmod(target, 0o755)
  return target
}
