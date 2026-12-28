#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { lint } from './check-source.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const result = await lint(ROOT)
for (const problem of result.problems) console.error(`LINT FAIL  ${problem}`)
console.log(`kentaur-ai-studio lint: ${result.files} files checked, ${result.problems.length} problem(s)`)
if (result.problems.length > 0) process.exitCode = 1
