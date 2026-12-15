export const UI_URLS = {
	HOME: '/',
	NOT_FOUND: '/404',
	SEARCH: '/search',
	PRODUCT: (slug: string) => `/products/${encodeURIComponent(slug)}`,
	PRICE_SHEET: '/price-sheet',
	WHOLESALE: '/wholesale',
	FAQ: '/faq',
	CONTACTS: '/contacts',
	OFFER: '/offer',
	RETURNS: '/returns',
	PRIVACY: '/privacy',
	CHECKOUT: '/checkout',
	CHECKOUT_SUCCESS: '/checkout/success',
	API: {
		// Same-origin Next route, not the NestJS API — see docs/cache-revalidation.md.
		REVALIDATE: '/api/revalidate'
	},
	CATALOG: {
		ROOT: '/catalog',
		FILAMENT: '/filament'
	},
	AUTH: {
		BASE: '/auth',
		LOGIN: '/auth/login',
		REGISTER: '/auth/register',
		SUCCESS: '/auth/success'
	},
	ACCOUNT: {
		BASE: '/account',
		PROFILE: '/account/profile',
		ORDERS: '/profile/orders',
		SETTINGS: '/account/settings'
	},
	PROFILE: {
		BASE: '/profile',
		ORDERS: '/profile/orders',
		ORDER_DETAILS: (id: string) => `/profile/orders/${id}`
	},
	ADMIN: {
		API_TOKENS: '/admin/api-tokens',
		BASE: '/admin',
		ORDERS: '/admin/orders',
		ORDER_DETAILS: (id: string) => `/admin/orders/${id}`,
		COUPONS: '/admin/coupons',
		CATEGORIES: '/admin/categories',
		COLORS: '/admin/colors',
		LANDINGS: '/admin/landings',
		STOREFRONT: '/admin/storefront',
		FEED: '/admin/feed',
		ADS: '/admin?view=ad-products',
		VENDORS: '/admin/vendors',
		USERS: '/admin/users',
		PRODUCTS: '/admin/products',
		CREATE_PRODUCT: '/admin/products/create',
		EDIT_PRODUCT: (id: string) => `/admin/products/${id}/edit`,
		PAYMENT_DETAILS: '/admin/payment-details',
		PAYMENT_DETAILS_IBAN: '/admin/payment-details/iban',
		PAYMENT_DETAILS_LIQPAY: '/admin/payment-details/liqpay',
		PAYMENT_DETAILS_MONOPAY: '/admin/payment-details/monopay',
		PAYMENT_DETAILS_CASH: '/admin/payment-details/cash',
		PAYMENT_DETAILS_COD: '/admin/payment-details/cod',
		WHOLESALE: '/admin/wholesale',
		STYLE_GUIDE: '/admin/style-guide'
	}
}
