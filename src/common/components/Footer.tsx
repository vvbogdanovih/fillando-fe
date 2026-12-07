import Image from 'next/image'
import Link from 'next/link'
import { Phone } from 'lucide-react'
import {
	CATALOG_NAV_LINK,
	CONTACTS,
	FOOTER_ROOTS,
	STATIC_NAV_LINKS,
	UI_URLS,
	type NavLink
} from '@/common/constants'
import { TelegramIcon, ViberIcon } from '@/common/components/icons/BrandIcons'
import { CookieSettingsButton } from '@/common/components/CookieSettingsButton'

const LINK = 'text-muted-foreground hover:text-primary text-sm transition-colors'
const HEADING = 'text-foreground mb-3 text-xs font-semibold tracking-wide uppercase'

export function Footer({ categories }: { categories: readonly NavLink[] }) {
	const shown = categories.slice(0, FOOTER_ROOTS)
	// Filled column by column, as many rows as half the list (with «Увесь каталог»): the two
	// columns stay even and sit as close as their longest name allows.
	const rows = Math.ceil((shown.length + 1) / 2)
	return (
		<footer className='border-border bg-background border-t'>
			<div className='container mx-auto max-w-7xl px-4 py-10'>
				<div className='grid gap-x-16 gap-y-8 sm:grid-cols-2 lg:grid-cols-[repeat(3,auto)] lg:justify-between'>
					{/* Logo and contacts */}
					<div className='flex flex-col items-start gap-4'>
						<Link
							href={UI_URLS.HOME}
							className='flex items-center gap-2 transition-opacity hover:opacity-80'
						>
							<Image
								src='/Fillando-120.webp'
								alt=''
								width={108}
								height={36}
								className='h-9 w-auto'
							/>
							<span className='gradient-text text-3xl leading-none font-bold'>
								Fillando
							</span>
						</Link>
						<div className='flex flex-col gap-2'>
							<a
								href={`tel:${CONTACTS.PHONE}`}
								className={`${LINK} flex items-center gap-1.5`}
							>
								<Phone className='size-4' />
								{CONTACTS.PHONE_DISPLAY}
							</a>
							<div className='flex items-center gap-3'>
								<a
									href={CONTACTS.VIBER_URL}
									className={`${LINK} flex items-center gap-1.5`}
									target='_blank'
									rel='noopener noreferrer'
								>
									<ViberIcon className='size-4' />
									Viber
								</a>
								<span className='text-muted-foreground/40'>|</span>
								<a
									href={CONTACTS.TELEGRAM_URL}
									className={`${LINK} flex items-center gap-1.5`}
									target='_blank'
									rel='noopener noreferrer'
								>
									<TelegramIcon className='size-4' />
									Telegram
								</a>
							</div>
						</div>
					</div>

					{/* The first `FOOTER_ROOTS` roots in two even columns, the rest behind «Увесь каталог»
					    (owner, 2026-12-07): one wrapping row of every root and the service links ran
					    into the logo, and a hundred roots would make a wall of links. */}
					<nav aria-label='Каталог'>
						<p className={HEADING}>Каталог</p>
						<ul
							className='grid grid-flow-col gap-x-12 gap-y-2'
							style={{ gridTemplateRows: `repeat(${rows}, auto)` }}
						>
							{shown.map(({ href, label }) => (
								<li key={href}>
									<Link href={href} className={LINK}>
										{label}
									</Link>
								</li>
							))}
							<li>
								<Link
									href={CATALOG_NAV_LINK.href}
									className='text-primary text-sm font-medium hover:underline'
								>
									Увесь каталог →
								</Link>
							</li>
						</ul>
					</nav>

					{/* The header keeps only search, the account and the cart (TD-0015). */}
					<nav aria-label='Покупцям'>
						<p className={HEADING}>Покупцям</p>
						<ul className='grid gap-y-2'>
							{[{ href: UI_URLS.HOME, label: 'Головна' }, ...STATIC_NAV_LINKS].map(
								({ href, label }) => (
									<li key={href}>
										<Link href={href} className={LINK}>
											{label}
										</Link>
									</li>
								)
							)}
						</ul>
					</nav>
				</div>

				<div className='border-border mt-8 flex flex-col gap-4 border-t pt-6 md:flex-row md:items-center md:justify-between'>
					<p className='text-muted-foreground text-xs'>
						© {new Date().getFullYear()} Fillando
					</p>
					<nav className='flex flex-wrap gap-x-5 gap-y-2'>
						<Link
							href={UI_URLS.OFFER}
							className='text-muted-foreground hover:text-primary text-xs transition-colors'
						>
							Публічна оферта
						</Link>
						<Link
							href={UI_URLS.RETURNS}
							className='text-muted-foreground hover:text-primary text-xs transition-colors'
						>
							Умови повернення
						</Link>
						<Link
							href={UI_URLS.PRIVACY}
							className='text-muted-foreground hover:text-primary text-xs transition-colors'
						>
							Політика конфіденційності
						</Link>
						<CookieSettingsButton />
					</nav>
				</div>
			</div>
		</footer>
	)
}
