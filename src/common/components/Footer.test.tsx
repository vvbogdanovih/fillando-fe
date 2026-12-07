import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Footer } from './Footer'

describe('Footer', () => {
	afterEach(cleanup)

	it('puts the category roots and the service links in their own columns', () => {
		render(
			<Footer
				categories={[
					{ href: '/filament', label: 'Філамент' },
					{ href: '/electrical', label: 'Електрика' }
				]}
			/>
		)
		const catalog = within(screen.getByRole('navigation', { name: 'Каталог' }))
		expect(catalog.getByRole('link', { name: 'Філамент' })).toHaveAttribute('href', '/filament')
		expect(catalog.getByRole('link', { name: 'Увесь каталог →' })).toHaveAttribute(
			'href',
			'/catalog'
		)
		const buyers = within(screen.getByRole('navigation', { name: 'Покупцям' }))
		for (const name of ['Головна', 'Прайс-лист', 'Опт', 'FAQ', 'Контакти'])
			expect(buyers.getByRole('link', { name })).toBeTruthy()
		expect(buyers.queryByRole('link', { name: 'Філамент' })).toBeNull()
	})
	it('lists the first ten roots and leaves the rest to the catalogue', () => {
		const roots = Array.from({ length: 100 }, (_, i) => ({
			href: `/c${i}`,
			label: `Категорія ${i}`
		}))
		render(<Footer categories={roots} />)
		const catalog = within(screen.getByRole('navigation', { name: 'Каталог' }))
		expect(catalog.getAllByRole('link')).toHaveLength(11)
		expect(catalog.getByRole('link', { name: 'Категорія 9' })).toBeTruthy()
		expect(catalog.queryByRole('link', { name: 'Категорія 10' })).toBeNull()
	})
})
