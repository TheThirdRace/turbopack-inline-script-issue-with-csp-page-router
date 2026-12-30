import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const pagesDirectory = '.next/server/pages'
const routesManifestPath = '.next/routes-manifest.json'
const inlineScriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi

const findHtmlFiles = async (directory) => {
	const entries = await readdir(directory, { withFileTypes: true })
	const nestedFiles = await Promise.all(
		entries.map(async (entry) => {
			const path = join(directory, entry.name)
			if (entry.isDirectory()) {
				return findHtmlFiles(path)
			}
			return entry.isFile() && path.endsWith('.html') ? [path] : []
		})
	)
	return nestedFiles.flat()
}

const getTurbopackHashes = async (htmlFiles) => {
	const hashes = new Set()
	for (const htmlFile of htmlFiles) {
		const html = await readFile(htmlFile, 'utf8')
		for (const [, attributes, content] of html.matchAll(inlineScriptPattern)) {
			if (/\bsrc\s*=/i.test(attributes) || !content.includes('TURBOPACK') || !content.includes('otherChunks')) {
				continue
			}
			const digest = createHash('sha256').update(content).digest('base64')
			hashes.add(`'sha256-${digest}'`)
		}
	}
	return hashes
}

const addHashesToPolicy = (policy, hashes) => {
	const directives = policy
		.split(';')
		.map((directive) => directive.trim())
		.filter(Boolean)
	const scriptSources = directives.filter((directive) => directive.startsWith('script-src '))
	if (scriptSources.length !== 1) {
		throw new Error(`Expected one script-src directive, found ${scriptSources.length}`)
	}

	const directiveIndex = directives.indexOf(scriptSources[0])
	const sources = new Set(scriptSources[0].split(/\s+/).slice(1))
	for (const hash of hashes) {
		sources.add(hash)
	}
	directives[directiveIndex] = `script-src ${[...sources].join(' ')}`
	return `${directives.join('; ')};`
}

const htmlFiles = await findHtmlFiles(pagesDirectory)
const hashes = await getTurbopackHashes(htmlFiles)
if (hashes.size === 0) {
	throw new Error(`No Turbopack inline bootstrap scripts found in ${pagesDirectory}`)
}

const manifest = JSON.parse(await readFile(routesManifestPath, 'utf8'))
let policyCount = 0
for (const route of manifest.headers || []) {
	for (const header of route.headers || []) {
		if (header.key.toLowerCase() === 'content-security-policy') {
			header.value = addHashesToPolicy(header.value, hashes)
			policyCount += 1
		}
	}
}
if (policyCount === 0) {
	throw new Error(`No Content-Security-Policy headers found in ${routesManifestPath}`)
}

await writeFile(routesManifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
console.log('Generated CSP hashes:', [...hashes].join(' '))
console.log('Scanned HTML files:', htmlFiles.join('\n'))
console.log(`Added ${hashes.size} Turbopack CSP hash(es) from ${htmlFiles.length} prerendered page(s).`)
