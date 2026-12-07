import { ReactNode, Suspense } from 'react'
import { Header } from '@/common/components/Header'
import { Footer } from '@/common/components/Footer'
import { JsonLd } from '@/common/components/JsonLd'
import { CookieConsentBanner } from '@/common/components/CookieConsentBanner'
import { NavigationProgress } from '@/common/components/NavigationProgress'
// Deep path, not the `motion` barrel — see the note in SmoothScrollProvider.
import { SmoothScrollProvider } from '@/common/components/motion/SmoothScrollProvider'
import { SITE_NAME, SITE_URL } from '@/common/constants/seo.constants'
import { CONTACTS } from '@/common/constants/contacts.constants'
import { getCategoryNavLinks } from '@/common/utils/navigation.utils'
import { categoryImage } from '@/common/utils/category-image.server'
import { StoreStrip } from '@/common/components/StoreStrip'
import { loadStorefrontSettings } from '@/common/utils/storefront-settings.server'

/**
 * `logo` pointed at `/logo.png`, which has never existed in `public/` — Google fetched a 404
 * and the organisation had no logo in the knowledge panel. `Fillando-logo.png` is the real
 * file (2199×518, comfortably over the 112px minimum).
 *
 * The contact, address and profile fields come from the same constants the footer and the
 * offer page render, so the markup cannot drift from what a visitor reads.
 */
const orgSchema = {
	'@context': 'https://schema.org',
	'@type': 'Organization',
	name: SITE_NAME,
	url: SITE_URL,
	logo: `${SITE_URL}/Fillando-logo.png`,
	email: CONTACTS.EMAIL,
	telephone: CONTACTS.PHONE,
	address: {
		'@type': 'PostalAddress',
		streetAddress: 'вул. Широка, 1',
		addressLocality: 'Львів',
		postalCode: '79000',
		addressCountry: 'UA'
	},
	contactPoint: {
		'@type': 'ContactPoint',
		contactType: 'customer service',
		telephone: CONTACTS.PHONE,
		email: CONTACTS.EMAIL,
		areaServed: 'UA',
		availableLanguage: ['uk']
	},
	sameAs: [CONTACTS.TELEGRAM_URL]
}

export default async function Layout({ children }: { children: ReactNode }) {
	// Fetched here, in the one server component every storefront page passes through, so the
	// links are in the HTML a crawler receives rather than appearing after hydration.
	// The roots' photos for the «Каталог» panel's tiles: the reads the home page's menu and each
	// category's own page make (one Data Cache entry each); a failure is a plain tile.
	const loadCategories = getCategoryNavLinks().then(links =>
		Promise.all(links.map(async link => ({ ...link, image: await categoryImage(link.href) })))
	)
	// The strip's lines are «Вітрина» copy (TD-0015); without the settings there is no strip.
	const [categories, settings] = await Promise.all([loadCategories, loadStorefrontSettings()])

	return (
		<SmoothScrollProvider>
			<div className='flex min-h-screen w-full flex-col'>
				{/* Wraps only the bar (useSearchParams), never page content: 404/308 stay real. */}
				<Suspense fallback={null}>
					<NavigationProgress />
				</Suspense>
				<JsonLd data={orgSchema} />
				<StoreStrip items={settings?.strip ?? []} />
				<Header categories={categories} />
				<div className='flex-1'>{children}</div>
				<Footer categories={categories} />
				{/* Storefront only — admin and auth are out of scope for the ads tag. */}
				<CookieConsentBanner />
			</div>
		</SmoothScrollProvider>
	)
}
