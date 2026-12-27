import { pathToFileURL } from 'node:url'

export function shouldBuild(env) {
  // Previews and deployments without Git metadata keep the normal Vercel behavior.
  if (
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_GIT_COMMIT_REF !== 'main' ||
    !env.VERCEL_GIT_COMMIT_MESSAGE
  ) {
    return true
  }

  // version.yml publishes merged code together with its version and changelog.
  return /^chore\(release\): v\d+\.\d+\.\d+ \[skip ci\]$/.test(env.VERCEL_GIT_COMMIT_MESSAGE.trim())
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const build = shouldBuild(process.env)
  console.info(
    build ? 'Build this deployment' : 'Skip production build; version.yml will publish the release',
  )
  // Vercel's Ignored Build Step uses 0 to cancel and 1 to continue.
  process.exitCode = build ? 1 : 0
}
