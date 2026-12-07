'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useId, useRef, useState, type FocusEvent } from 'react'
import { usePathname } from 'next/navigation'
import { ChevronDown, Package } from 'lucide-react'
import { CATALOG_NAV_LINK, MENU_TILE_CHILDREN, type NavLink } from '@/common/constants'
import { isNavLinkActive } from '@/common/utils/navigation.utils'
import { cn } from '@/common/utils/shad-cn.utils'
import { useCatalogTrail } from '@/common/hooks/useCatalogTrail'

/** How long the panel waits before closing, so the pointer can travel from the label into it. */
const CLOSE_DELAY_MS = 150

const flatten = (links: readonly NavLink[]): NavLink[] =>
	links.flatMap(link => [link, ...flatten(link.children ?? [])])

/**
 * «Каталог» in the desktop header with the category roots as tiles in a panel under the header,
 * instead of one header link per root category (the row overflowed and squeezed the search).
 *
 * The panel opens on mouse hover and on the chevron (a button: Enter/Space, and the tap on a touch
 * screen); keyboard focus never opens it, so Tab walks the header rather than every category
 * (owner decision 31.10.2026). Escape closes it and returns focus to the chevron. A touch's
 * emulated mouse events are ignored (pointer events filtered by type), so one tap opens it once.
 * The label stays a plain link to `/catalog`. The links are always rendered and only hidden
 * (`invisible`, out of the Tab order while closed): the roots and their first sub-categories have
 * to be in the HTML a crawler receives, which is why the layout fetches them on the server. The
 * deeper levels are not repeated on every page (owner, 2026-12-07): a crawler reaches them through
 * `/catalog` and each group's own page, which list their sub-categories.
 */
export function CatalogMenu({ categories }: { categories: readonly NavLink[] }) {
	const pathname = usePathname()
	const panelId = useId()
	const [open, setOpen] = useState(false)
	const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
	const trigger = useRef<HTMLButtonElement>(null)

	const cancelClose = () => {
		if (closeTimer.current) clearTimeout(closeTimer.current)
		closeTimer.current = null
	}
	const show = () => {
		cancelClose()
		setOpen(true)
	}
	const hideSoon = () => {
		cancelClose()
		closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS)
	}
	const hide = () => {
		cancelClose()
		setOpen(false)
	}

	// A navigation through the panel (or anywhere else) closes it.
	useEffect(() => hide(), [pathname])
	useEffect(() => cancelClose, [])

	// A large catalogue's deep page is not in the HTML: where it sits is read (P09).
	const trail = useCatalogTrail(pathname, categories)
	const active =
		trail.size > 0 ||
		[CATALOG_NAV_LINK, ...flatten(categories)].some(link =>
			isNavLinkActive(pathname, link.href)
		)

	return (
		<div
			// Hover is a mouse's (or a pen's); a touch only taps the chevron.
			onPointerEnter={event => {
				if (event.pointerType !== 'touch') show()
			}}
			onPointerLeave={event => {
				if (event.pointerType !== 'touch') hideSoon()
			}}
			onBlur={(event: FocusEvent<HTMLDivElement>) => {
				if (!event.currentTarget.contains(event.relatedTarget)) hide()
			}}
			onKeyDown={event => {
				if (event.key === 'Escape' && open) {
					hide()
					if (event.target !== trigger.current) trigger.current?.focus()
				}
			}}
		>
			{/* A button in the marketplace header (TD-0015): the link and the chevron in one pill. */}
			<div
				className={cn(
					'flex h-12 items-center gap-0.5 rounded-xl px-3 transition-colors',
					active || open ? 'bg-primary/20' : 'bg-primary/10 hover:bg-primary/20'
				)}
			>
				<Link
					href={CATALOG_NAV_LINK.href}
					aria-current={pathname === CATALOG_NAV_LINK.href ? 'page' : undefined}
					className={cn(
						'text-foreground text-sm whitespace-nowrap',
						active || open ? 'font-semibold' : 'font-medium'
					)}
				>
					{CATALOG_NAV_LINK.label}
				</Link>
				<button
					ref={trigger}
					type='button'
					aria-expanded={open}
					aria-controls={panelId}
					aria-label='Категорії каталогу'
					onClick={() => (open ? hide() : show())}
					className='text-muted-foreground hover:text-primary flex h-6 w-6 items-center justify-center rounded-md'
				>
					<ChevronDown
						className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
					/>
				</button>
			</div>

			<div
				id={panelId}
				className={cn(
					'border-border bg-background absolute inset-x-0 top-full border-b shadow-lg transition-[opacity,transform] duration-150',
					open
						? 'visible translate-y-0 opacity-100'
						: 'pointer-events-none invisible -translate-y-1 opacity-0'
				)}
			>
				{/* Many roots scroll inside the panel rather than past the bottom of the window. */}
				<div
					data-lenis-prevent
					className='container mx-auto max-h-[calc(100vh-8rem)] max-w-7xl overflow-y-auto px-4 py-5'
				>
					<ul className='grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3'>
						{categories.map(link => (
							<CategoryTile
								key={link.href}
								link={link}
								pathname={pathname}
								current={
									trail.has(link.href) ||
									flatten([link]).some(item =>
										isNavLinkActive(pathname, item.href)
									)
								}
								onNavigate={hide}
							/>
						))}
					</ul>
					<div className='border-border mt-5 border-t pt-4'>
						<Link
							href={CATALOG_NAV_LINK.href}
							onClick={hide}
							className='text-primary text-sm font-medium hover:underline'
						>
							Увесь каталог →
						</Link>
					</div>
				</div>
			</div>
		</div>
	)
}

/**
 * One root of the «Каталог» panel (owner, 2026-12-07): its photo from the admin, its name, its
 * first `MENU_TILE_CHILDREN` sub-categories and «Ще N» for the rest — the root's own page lists
 * them. Equal tiles in a grid instead of a column per root holding its whole tree: those columns
 * grew unevenly, the roots without sub-categories stood empty and every new root made it worse.
 */
function CategoryTile({
	link,
	pathname,
	current,
	onNavigate
}: {
	link: NavLink
	pathname: string
	current: boolean
	onNavigate: () => void
}) {
	const children = link.children ?? []
	const listed = children.slice(0, MENU_TILE_CHILDREN)
	const rest = children.length - listed.length + (link.more ?? 0)
	return (
		<li
			className={cn(
				'bg-card flex min-w-0 gap-3 rounded-2xl border p-3 transition-colors',
				current ? 'border-primary' : 'border-border hover:border-primary/60'
			)}
		>
			{/* The photo repeats the name's link: out of the Tab order and the accessibility tree. */}
			<Link
				href={link.href}
				onClick={onNavigate}
				tabIndex={-1}
				aria-hidden
				className='shrink-0'
			>
				{link.image ? (
					<Image
						src={link.image}
						alt=''
						width={128}
						height={128}
						sizes='56px'
						className='size-14 rounded-xl object-cover'
					/>
				) : (
					<span
						data-testid='tile-placeholder'
						className='bg-secondary text-muted-foreground flex size-14 items-center justify-center rounded-xl'
					>
						<Package size={22} strokeWidth={1.6} />
					</span>
				)}
			</Link>
			<div className='min-w-0 flex-1'>
				<Link
					href={link.href}
					onClick={onNavigate}
					aria-current={isNavLinkActive(pathname, link.href) ? 'page' : undefined}
					className='text-foreground hover:text-primary block text-sm leading-snug font-semibold break-words transition-colors'
				>
					{link.label}
				</Link>
				{/* Room for three lines in every tile, filled or not (owner, 2026-12-07): the tiles
				    stay one size whatever a root holds. */}
				<ul className='mt-1 flex min-h-[calc(3*1.25rem+2*0.125rem)] flex-col gap-0.5 text-[13px] leading-5'>
					{listed.map(child => (
						<li key={child.href} className='truncate'>
							<Link
								href={child.href}
								onClick={onNavigate}
								aria-current={
									isNavLinkActive(pathname, child.href) ? 'page' : undefined
								}
								className={cn(
									'transition-colors',
									isNavLinkActive(pathname, child.href)
										? 'text-foreground font-semibold'
										: 'text-muted-foreground hover:text-primary'
								)}
							>
								{child.label}
							</Link>
						</li>
					))}
					{rest > 0 && (
						<li>
							<Link
								href={link.href}
								onClick={onNavigate}
								aria-label={`${link.label}: ще ${rest}`}
								className='text-primary hover:underline'
							>
								Ще {rest} →
							</Link>
						</li>
					)}
				</ul>
			</div>
		</li>
	)
}
