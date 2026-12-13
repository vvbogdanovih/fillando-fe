import Image from 'next/image'
import Link from 'next/link'
import { Package } from 'lucide-react'
import { productsCount } from '@/common/utils'
import type { HubTile } from '../catalog-hub.server'

/**
 * A group's sub-categories above its product grid (owner, 2026-12-13): one compact band — a small
 * photo, the name and how many products — so the products are on the first screen. On a phone the
 * band scrolls sideways; from `md` the tiles wrap. They are links, not filters: the «Категорія»
 * section of the sidebar narrows the grid in place, a tile opens the category with its own
 * characteristics.
 */
export function SubcategoryTiles({ label, tiles }: { label: string; tiles: HubTile[] }) {
	if (tiles.length === 0) return null
	return (
		<nav aria-label={label} className='mb-8'>
			<ul className='-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0'>
				{tiles.map(tile => (
					<li key={tile.id} className='w-32 shrink-0 snap-start md:w-36'>
						<Link
							href={tile.href}
							className='border-border bg-card hover:border-primary group flex h-full flex-col items-center gap-2 rounded-2xl border p-2.5 text-center transition-colors'
						>
							{tile.image ? (
								<Image
									src={tile.image}
									alt=''
									width={128}
									height={128}
									className='size-20 rounded-xl object-cover md:size-24'
								/>
							) : (
								<span
									aria-hidden
									className='bg-secondary text-muted-foreground flex size-20 items-center justify-center rounded-xl md:size-24'
								>
									<Package size={26} strokeWidth={1.6} />
								</span>
							)}
							<span className='group-hover:text-primary-strong line-clamp-2 text-sm leading-snug font-medium transition-colors'>
								{tile.name}
							</span>
							<span className='text-muted-foreground mt-auto text-xs'>
								{productsCount(tile.count)}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</nav>
	)
}
