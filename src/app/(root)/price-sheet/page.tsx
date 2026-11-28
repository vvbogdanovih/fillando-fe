import { loadCatalogTree } from '@/common/utils/catalog-tree.server'
import { PriceSheet } from './PriceSheet'

export default async function PriceSheetPage() {
	const roots = await loadCatalogTree().catch(() => [])
	const categories: { id: string; label: string }[] = []
	const pending = roots.map(node => ({ node, label: node.name })).reverse()
	while (pending.length) {
		const { node, label } = pending.pop()!
		if (node.kind === 'product') categories.push({ id: node.id, label })
		for (const child of [...node.children].reverse()) {
			pending.push({ node: child, label: `${label} / ${child.name}` })
		}
	}
	return <PriceSheet categories={categories} />
}
